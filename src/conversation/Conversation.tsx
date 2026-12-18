import { Pencil, Settings, Square } from "lucide-react";
import { useRef, useState } from "react";
import { format } from "../i18n/format";
import { PracticeSession } from "../practice/PracticeSession";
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
  const [changing, editPartner] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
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
  const review = () => void end("review");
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
    <PracticeSession
      busy={mic || closing || checking}
      hasAnswers={hasAnswers || editing}
      close={close}
      review={ready || speaking || phase.kind === "failed" ? review : undefined}
    >
      {(exit) =>
        phase.kind === "setup" ? (
          <main className="scene-preview" ref={preview}>
            <Rehearsal
              intro={
                <>
                  <PageHeader step title={personal ? "What do you want to say?" : scenario.title} />
                  {hasAnswers && (
                    <p role="status">
                      Only the scene is shared again. Earlier answers stay in Review.
                    </p>
                  )}
                </>
              }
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
            >
              <div className="actions mt-3 justify-center">
                {hasAnswers && (
                  <button className="quiet" type="button" onClick={review}>
                    Review my answers
                  </button>
                )}
                {exit}
              </div>
            </Rehearsal>
          </main>
        ) : editing ? (
          <CheckWords answer={phase.answer} note={phase.note} submit={edit}>
            {exit}
          </CheckWords>
        ) : ready && changing ? (
          <ChangePartner
            scene={scene}
            personal={personal}
            settings={settings}
            close={() =>
              changeView(
                () => editPartner(false),
                () => trigger.current?.focus(),
              )
            }
            restart={(config, next, selection) => {
              editPartner(false);
              void end(() => {
                change(next);
                choosePartner(selection.partner);
                update(selection);
                start(config, next);
              });
            }}
          />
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
                <div className="turn">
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
                      english={
                        settings.english && settings.captions && setup.language === "English"
                      }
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
                  {!mic && (
                    <div className="actions justify-center">
                      <button
                        type="button"
                        className="quiet"
                        aria-label="Conversation settings"
                        title="Conversation settings"
                        ref={trigger}
                        onClick={() => {
                          mute();
                          changeView(() => editPartner(true));
                        }}
                      >
                        <Settings />
                      </button>
                      {exit}
                      {cost !== null && cost > 0 && (
                        <span className="hint" title="Estimated API cost">
                          <span className="sr-only">Estimated API cost </span>
                          <bdi>~US${format.dollars(cost)}</bdi>
                        </span>
                      )}
                    </div>
                  )}
                </div>
              </>
            )}
            {ready && answers.length === 6 && (
              <p className="hint">Review keeps your last six answers.</p>
            )}
            {(speaking || phase.kind === "failed") && exit}
          </main>
        )
      }
    </PracticeSession>
  );
}
