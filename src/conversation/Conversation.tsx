import { Pencil, Square } from "lucide-react";
import { useRef, useState } from "react";
import { explain } from "../desktop";
import { format } from "../i18n/format";
import { PracticeBar } from "../practice/PracticeBar";
import { AppLogo } from "../ui/AppLogo";
import { changeView } from "../ui/changeView";
import { PageHeader } from "../ui/PageHeader";
import { ReadAloud } from "../ui/ReadAloud";
import { Recorder } from "../ui/Recorder";
import { StepTitle } from "../ui/StepTitle";
import { useOnline } from "../ui/useOnline";
import { ChangePartner } from "./ChangePartner";
import { CheckWords } from "./CheckWords";
import { ConversationReview } from "./ConversationReview";
import { type Options, providers, usesText } from "./partners";
import { Rehearsal } from "./Rehearsal";
import type { Scenario } from "./scenes";
import type { useConversation } from "./useConversation";

export function Conversation({
  scenario,
  conversation,
  settings,
  update,
}: Options & {
  scenario: Scenario;
  conversation: ReturnType<typeof useConversation>;
}) {
  const online = useOnline();
  const [scene, change] = useState(scenario.scene);
  const personal = scenario.id === "personal";
  const { phase, setup, answers, cost, start, recorded, type, edit, discard, end, mute } =
    conversation;
  const [mic, recording] = useState(false);
  const [device, select] = useState(settings.device);
  const [error, report] = useState("");
  const [partner, choosePartner] = useState(settings.partner);
  const configure: Options["update"] = ({ partner: choice, ...preferences }) => {
    if (choice) choosePartner(choice);
    if (Object.keys(preferences).length) update(preferences);
  };
  const hasAnswers = answers.length > 0;
  const ready = phase.kind === "ready";
  const speaking = phase.kind === "partner";
  const closing = phase.kind === "closing";
  const editing = phase.kind === "edit";
  const checking = phase.kind === "checking";
  const name = partner.provider === "off" ? "" : providers[partner.provider];

  const { close } = conversation;
  const preview = useRef<HTMLElement>(null);
  function finish() {
    if (hasAnswers) void end("review");
    else void close().catch((e) => report(explain(e)));
  }
  if (phase.kind === "review")
    return (
      <ConversationReview
        responses={answers}
        scenario={personal ? { ...scenario, title: "Your rehearsal" } : scenario}
        settings={settings}
        close={close}
      />
    );

  return (
    <div className="session conversation">
      <PracticeBar
        busy={mic || closing || checking}
        hasAnswers={hasAnswers || editing}
        close={close}
        finish={ready || speaking || phase.kind === "failed" ? finish : undefined}
      >
        {ready && setup && (
          <div className="partner-controls">
            <ChangePartner
              scene={scene}
              personal={personal}
              disabled={mic}
              settings={settings}
              restart={(config, next, selection) =>
                void end(() => {
                  change(next);
                  choosePartner(selection.partner);
                  update(selection);
                  start(config, next);
                })
              }
            />
            {cost !== null && cost > 0 && (
              <span className="hint" title="Estimated API cost">
                <span className="sr-only">Estimated API cost </span>
                <bdi>~US${format.dollars(cost)}</bdi>
              </span>
            )}
          </div>
        )}
      </PracticeBar>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {phase.kind === "setup" ? (
        <main className="scene-preview" ref={preview}>
          <PageHeader step title={personal ? "What do you want to say?" : scenario.title} />
          {hasAnswers && (
            <p role="status">Only the scene is shared again. Earlier answers stay in Review.</p>
          )}
          <Rehearsal
            scene={scene}
            change={personal ? change : undefined}
            temporary
            settings={{ ...settings, partner }}
            update={configure}
            start={(config) =>
              changeView(() => {
                if (!preview.current) return;
                if (partner !== settings.partner) update({ partner });
                start(config, scene);
              })
            }
          />
          {hasAnswers && (
            <button className="quiet mt-3" type="button" onClick={finish}>
              Review my answers
            </button>
          )}
        </main>
      ) : editing ? (
        <CheckWords answer={phase.answer} note={phase.note} submit={edit} />
      ) : (
        <main className="focus" aria-label={scenario.title}>
          {(ready || speaking) && <AppLogo />}
          {closing && <p role="status">Ending conversation…</p>}
          {speaking && (
            <>
              <p role="status">{phase.speaking ? "Partner speaking…" : "Waiting for reply…"}</p>
              {phase.line && (
                <p className="spoken-line" dir="auto">
                  {phase.line}
                </p>
              )}
              <button type="button" className="secondary" onClick={() => void end("setup")}>
                <Square />
                Stop reply
              </button>
              <p className="hint">Stopping ends this conversation.</p>
            </>
          )}
          {checking && (
            <>
              <p role="status">Checking audio…</p>
              <button type="button" className="quiet" onClick={() => void discard()}>
                Discard recording
              </button>
            </>
          )}
          {phase.kind === "failed" && (
            <>
              <StepTitle>Conversation ended</StepTitle>
              <p role="alert">{phase.error}</p>
              {name && !phase.unsent && (
                <p className="hint">
                  The request may have reached {name}. Check usage before trying again.
                </p>
              )}
              <button type="button" className="primary" onClick={() => void end("setup")}>
                Back to setup
              </button>
            </>
          )}
          {ready && setup && (
            <>
              <StepTitle>{phase.line || "Your turn"}</StepTitle>
              {phase.error && <p role="alert">{phase.error}</p>}
              {!online && !mic ? (
                <p role="status">Reconnect to reply.</p>
              ) : (
                <Recorder
                  device={device}
                  selectDevice={select}
                  turn={{ ...partner, reviewWords: usesText(setup.model) }}
                  onActive={(active) => {
                    if (active) mute();
                    recording(active);
                  }}
                  onTake={recorded}
                  english={settings.english && settings.captions && setup.language === "English"}
                >
                  <div className="actions conversation-actions">
                    {setup.voice === "system" && (
                      <ReadAloud
                        text={phase.line}
                        rate={setup.speed}
                        voice={settings.voice}
                        automatic={phase.auto}
                      />
                    )}
                    <button type="button" className="quiet" onClick={type}>
                      <Pencil />
                      Type a reply
                    </button>
                  </div>
                </Recorder>
              )}
            </>
          )}
          {ready && answers.length === 6 && (
            <p className="hint">Review keeps your last six answers.</p>
          )}
        </main>
      )}
    </div>
  );
}
