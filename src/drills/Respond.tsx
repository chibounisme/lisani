import { Lightbulb, Pencil, Phone } from "lucide-react";
import { type ReactNode, useState } from "react";
import type { Take } from "../desktop";
import { hasNonLatinText } from "../practice/feedback";
import { TypedAnswer } from "../practice/TypedAnswer";
import type { Preferences } from "../preferences";
import { ReadAloud, stopSpeaking } from "../ui/ReadAloud";
import { Recorder } from "../ui/Recorder";
import { type Attempt, type PauseMarks, spokenPrompt } from "./modes";
import { passageText } from "./ReadAlong";
import { Reading, Seats, Street } from "./Visuals";

type Props = {
  entry: Attempt;
  settings: Preferences;
  device: string | null;
  selectDevice: (id: string | null) => void;
  active: boolean;
  onActive: (active: boolean) => void;
  checkInput: boolean;
  captions: boolean;
  showCaptions: (show: boolean) => void;
  submit: (take: Take | null, text?: string, marks?: PauseMarks) => void;
  children?: ReactNode;
  notes: string;
  write: (text: string) => void;
};

export function Respond({
  entry,
  settings,
  device,
  selectDevice,
  active,
  onActive,
  checkInput,
  captions,
  showCaptions,
  submit,
  children,
  notes,
  write,
}: Props) {
  const { turn, test } = entry;
  const [cue, help] = useState(false);
  const [typing, type] = useState(false);
  const [hidden, hide] = useState(false);
  const [marks, update] = useState(entry.marks);
  const { partner, source, line } = turn;
  const [draft, follow] = useState<string | null>(null);
  const scripted = !!line && !hasNonLatinText(line);
  const words = source ?? (line ? passageText(line) : spokenPrompt(turn));
  const learning = !!source && !hidden;
  const material = turn.seats || turn.map || line || partner || learning || turn.context;
  return (
    <>
      {material && (
        <div className="drill-sheet glass">
          {turn.context && <p>{turn.context}</p>}
          {turn.seats && (
            <div>
              <Seats counts={turn.seats} />
              <details className="prep-notes">
                <summary>My notes</summary>
                <textarea
                  dir="auto"
                  aria-label="Notes for this briefing"
                  maxLength={1800}
                  value={notes}
                  rows={3}
                  onChange={(e) => write(e.target.value)}
                  placeholder="Only for this rehearsal"
                />
              </details>
            </div>
          )}
          {turn.map && <Street map={turn.map} marked />}
          {line && (
            <Reading
              line={line}
              draft={draft}
              editable={!test && !turn.emphasis && !active}
              marks={marks}
              update={update}
            />
          )}
          {learning && <p>{words}</p>}
          {partner && (
            <section className="caller-message">
              <h2>
                {partner.phone && <Phone />}
                {partner.name}
                {partner.phone && <span>Simulated call</span>}
              </h2>
              {captions && <p>{words}</p>}
            </section>
          )}
        </div>
      )}
      <div className="chips drill-tools" inert={active}>
        {(!source || learning) && (
          <ReadAloud
            text={words}
            rate={settings.rate}
            voice={settings.voice}
            automatic={settings.narration && !turn.private}
          />
        )}
        {partner && (
          <button type="button" className="quiet" onClick={() => showCaptions(!captions)}>
            {captions ? "Hide partner captions" : "Show partner captions"}
          </button>
        )}
        {!test && !learning && (
          <button className="link" type="button" aria-expanded={cue} onClick={() => help(!cue)}>
            <Lightbulb />
            {cue ? "Hide cue" : "Give me a cue"}
          </button>
        )}
        {children}
      </div>
      {cue && <p className="hint drill-cue">{turn.cue}</p>}
      {learning ? (
        <div className="actions">
          <button type="button" className="primary" onClick={() => hide(true)}>
            Hide message and retell
          </button>
        </div>
      ) : (
        <>
          <Recorder
            device={device}
            selectDevice={selectDevice}
            checkInput={checkInput}
            english={settings.english && settings.captions && (!line || scripted)}
            follow={scripted ? follow : undefined}
            onTake={(take) => submit(take, undefined, marks)}
            onActive={(recording) => {
              follow(null);
              onActive(recording);
            }}
          />
          <button
            type="button"
            className="quiet"
            disabled={active}
            onClick={() => {
              stopSpeaking();
              type(true);
            }}
          >
            <Pencil />
            Continue without recording
          </button>
          {typing && (
            <TypedAnswer close={() => type(false)} submit={(text) => submit(null, text, marks)} />
          )}
        </>
      )}
    </>
  );
}
