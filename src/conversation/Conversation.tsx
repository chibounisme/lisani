import { Square } from "lucide-react";
import { useRef, useState } from "react";
import { rehearsal } from "../i18n/messages";
import { PracticeSession } from "../practice/PracticeSession";
import { useTranscripts } from "../practice/useAnswers";
import { useSpeech } from "../settings/useSpeech";
import { AppLogo } from "../ui/AppLogo";
import { changeView } from "../ui/changeView";
import { IconButton } from "../ui/IconButton";
import { PageHeader } from "../ui/PageHeader";
import { ReadAloud } from "../ui/ReadAloud";
import { StepTitle } from "../ui/StepTitle";
import { useOnline } from "../ui/useOnline";
import { ChangePartner } from "./ChangePartner";
import { CheckWords } from "./CheckWords";
import { ConversationReview, type ReviewStep } from "./ConversationReview";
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

  useTranscripts(
    answers,
    ready && captions && partner.review && phase.followUp ? answers.at(-1)?.offset : undefined,
    conversation.transcribe,
  );
  const preview = useRef<HTMLElement>(null);
  const review = () => void end("review");
  const session = useRef<HTMLDivElement>(null);
  const [reviewStep, setStep] = useState<ReviewStep>();
  const step = reviewStep ?? (partner.review ? "review" : "finish");

  return (
    <PracticeSession
      ref={session}
      busy={mic || closing || checking || (phase.kind === "review" && step !== "review")}
      hasAnswers={hasAnswers || confirming}
      close={conversation.close}
      review={
        ready || speaking || phase.kind === "failed" || phase.kind === "feedback"
          ? review
          : undefined
      }
    >
      {(exit) =>
        phase.kind === "review" ? (
          <ConversationReview
            session={session}
            step={step}
            setStep={setStep}
            conversation={conversation}
            feedback={phase.feedback}
            captions={captions}
            scenario={personal ? { ...scenario, title: "Your rehearsal" } : scenario}
            summaryByDefault={settings.history}
          >
            {exit}
          </ConversationReview>
        ) : phase.kind === "setup" ? (
          <main className="scene-preview" ref={preview}>
            <Rehearsal
              intro={
                <>
                  <PageHeader step title={personal ? rehearsal.question : scenario.title} />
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
            {(checking || phase.kind === "feedback") && (
              <>
                <p role="status">{checking ? "Checking audio…" : "Waiting for feedback…"}</p>
                <div className="turn">
                  <button type="button" className="quiet" onClick={checking ? discard : review}>
                    {checking ? "Discard recording" : "Stop waiting"}
                  </button>
                </div>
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
                <div className="turn">
                  <div className="call-controls">
                    <IconButton
                      label="Stop reply"
                      title="Stop reply and return to setup"
                      onClick={() => void end("setup")}
                    >
                      <Square fill="currentColor" />
                    </IconButton>
                    {exit}
                  </div>
                </div>
              </>
            )}
            {phase.kind === "failed" && (
              <FailedTurn error={phase.error} unsent={phase.unsent} back={() => void end("setup")}>
                {exit}
              </FailedTurn>
            )}
            {ready && setup && (
              <>
                <StepTitle>{phase.line || "Your turn"}</StepTitle>
                {phase.error && <p role="alert">{phase.error}</p>}
                <TurnActions
                  active={mic}
                  online={online}
                  exit={exit}
                  settingsButton={trigger}
                  openSettings={() => {
                    mute();
                    changeView(() => editPartner(true));
                  }}
                  device={device}
                  selectDevice={select}
                  turn={{
                    mode: partner.mode,
                    patience: partner.patience,
                    reviewWords: usesTranscript(setup.model),
                  }}
                  onActive={(active) => {
                    if (active) mute();
                    recording(active);
                  }}
                  onTake={(take) => recorded(take, partner.mode)}
                  english={captions && setup.language === "English"}
                >
                  {online && setup.voice === "system" && (
                    <div className="actions justify-center">
                      <ReadAloud
                        text={phase.line}
                        rate={setup.speed}
                        voice={settings.voice}
                        automatic={phase.auto}
                      />
                    </div>
                  )}
                  {answers.length === 6 && (
                    <p className="hint">Only the last six answers are available for replay.</p>
                  )}
                </TurnActions>
              </>
            )}
          </main>
        )
      }
    </PracticeSession>
  );
}
