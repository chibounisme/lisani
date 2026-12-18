import { Square } from "lucide-react";
import { useRef, useState } from "react";
import { PracticeSession } from "../practice/PracticeSession";
import { useTranscripts } from "../practice/useAnswers";
import { useSpeech } from "../settings/useSpeech";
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
import { FailedTurn } from "./FailedTurn";
import { type Options, usesTranscript } from "./partners";
import { Rehearsal } from "./Rehearsal";
import type { Scenario } from "./scenes";
import { TurnActions } from "./TurnActions";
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
  const { phase, setup, answers, start, recorded, confirm, discard, end, mute } = conversation;
  const [changing, editPartner] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const [mic, recording] = useState(false);
  const [device, select] = useState(settings.device);
  const { partner } = settings;
  const { status } = useSpeech(
    settings.captions && !!setup && (setup.language === "English" || phase.kind === "review"),
  );
  const captions = settings.captions && status === "ready";
  const hasAnswers = answers.length > 0;
  const ready = phase.kind === "ready";
  const speaking = phase.kind === "partner";
  const closing = phase.kind === "closing";
  const confirming = phase.kind === "confirm";
  const checking = phase.kind === "checking";

  const { close } = conversation;
  useTranscripts(
    answers,
    ready && captions && partner.review && phase.followUp ? answers.at(-1)?.offset : undefined,
    conversation.transcribe,
  );
  const preview = useRef<HTMLElement>(null);
  const review = () => void end("review");
  if (phase.kind === "review")
    return (
      <ConversationReview
        responses={answers}
        patchAnswer={conversation.patchAnswer}
        transcribe={conversation.transcribe}
        feedback={phase.feedback}
        captions={captions}
        scenario={personal ? { ...scenario, title: "Your rehearsal" } : scenario}
        settings={settings}
        close={close}
      />
    );

  return (
    <PracticeSession
      busy={mic || closing || checking}
      hasAnswers={hasAnswers || confirming}
      close={close}
      review={
        ready || speaking || phase.kind === "failed" || phase.kind === "feedback"
          ? review
          : undefined
      }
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
              device={device}
              selectDevice={select}
              scene={scene}
              change={personal ? change : undefined}
              settings={settings}
              start={(config, selection) =>
                changeView(() => {
                  if (!preview.current) return;
                  update(selection);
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
        ) : confirming ? (
          <CheckWords answer={phase.answer} discard={discard} confirm={confirm}>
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
                update(selection);
                start(config, next);
              });
            }}
          />
        ) : (
          <main className="focus" aria-label={scenario.title}>
            {(ready || speaking) && <AppLogo />}
            {closing && <p role="status">Ending conversation…</p>}
            {phase.kind === "feedback" && (
              <>
                <p role="status">Waiting for feedback…</p>
                <button type="button" className="secondary" onClick={review}>
                  Stop waiting
                </button>
                <p className="hint">Your partner may still charge for this reply.</p>
              </>
            )}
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
              <FailedTurn
                error={phase.error}
                unsent={phase.unsent}
                back={() => void end("setup")}
              />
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
                      turn={{ ...partner, reviewWords: usesTranscript(setup.model) }}
                      onActive={(active) => {
                        if (active) mute();
                        recording(active);
                      }}
                      onTake={(take) => recorded(take, partner.mode)}
                      english={captions && setup.language === "English"}
                    >
                      {setup.voice === "system" && (
                        <div className="actions conversation-actions">
                          <ReadAloud
                            text={phase.line}
                            rate={setup.speed}
                            voice={settings.voice}
                            automatic={phase.auto}
                          />
                        </div>
                      )}
                    </Recorder>
                  )}
                  {!mic && (
                    <TurnActions
                      settingsButton={trigger}
                      openSettings={() => {
                        mute();
                        changeView(() => editPartner(true));
                      }}
                      feedback={phase.followUp && online ? conversation.feedback : undefined}
                      textPartner={usesTranscript(setup.model)}
                      answerLimit={answers.length === 6}
                    >
                      {exit}
                    </TurnActions>
                  )}
                </div>
              </>
            )}
            {(speaking || phase.kind === "failed") && exit}
          </main>
        )
      }
    </PracticeSession>
  );
}
