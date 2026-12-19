import { Square } from "lucide-react";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { callMessages } from "../i18n/conversation";
import { useI18n } from "../i18n/useI18n";
import { PracticeSession } from "../practice/PracticeSession";
import { AppLogo } from "../ui/AppLogo";
import { changeView } from "../ui/changeView";
import { IconButton } from "../ui/IconButton";
import { PageHeader } from "../ui/PageHeader";
import { StepTitle } from "../ui/StepTitle";
import { useOnline } from "../ui/useOnline";
import type { Scene } from "./api";
import { ChangePartner } from "./ChangePartner";
import { ConversationReview, type ReviewStep } from "./ConversationReview";
import { FailedTurn } from "./FailedTurn";
import type { Options } from "./partners";
import { Rehearsal } from "./Rehearsal";
import { TurnActions } from "./TurnActions";
import type { useConversation } from "./useConversation";

export function Conversation({
  scene,
  change,
  conversation,
  settings,
  update,
}: Options & {
  scene: Scene;
  change: (scene: Scene) => void;
  conversation: ReturnType<typeof useConversation>;
}) {
  const { language } = useI18n();
  const copy = callMessages[language];
  const online = useOnline();
  const { phase, setup, answers, start, recorded, discard, end, camera } = conversation;
  const [changing, editPartner] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const [mic, recording] = useState(false);
  const [device, select] = useState(settings.device);
  const { partner } = settings;
  const captions = settings.captions;
  const hasAnswers = answers.length > 0;
  const ready = phase.kind === "ready";
  const speaking = phase.kind === "partner";
  const closing = phase.kind === "closing";
  const checking = phase.kind === "checking";

  useEffect(() => {
    if (!ready) recording(false);
  }, [ready]);
  const expire = useEffectEvent(conversation.expire);
  useEffect(() => {
    if (!ready || mic) return;
    const timer = setTimeout(expire, 180000);
    return () => clearTimeout(timer);
  }, [ready, mic]);
  const preview = useRef<HTMLElement>(null);
  const review = () => void end("review");
  const session = useRef<HTMLDivElement>(null);
  const [reviewStep, setStep] = useState<ReviewStep>();
  const step = reviewStep ?? (partner.review ? "review" : "finish");

  return (
    <PracticeSession
      ref={session}
      busy={mic || closing || checking || (phase.kind === "review" && step !== "review")}
      hasAnswers={hasAnswers}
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
            summaryByDefault={settings.history}
          >
            {exit}
          </ConversationReview>
        ) : phase.kind === "setup" ? (
          <main className="page scene-preview" ref={preview}>
            <Rehearsal
              intro={
                <>
                  <PageHeader step title={copy.partnerQuestion} />
                  {hasAnswers && <p role="status">{copy.sharedAgain}</p>}
                </>
              }
              device={device}
              selectDevice={select}
              scene={scene}
              change={change}
              settings={settings}
              start={(config, selection, shareCamera) =>
                changeView(() => {
                  if (!preview.current) return;
                  update(selection);
                  start(config, scene, shareCamera);
                })
              }
            >
              <div className="actions mt-3 justify-center">
                {hasAnswers && (
                  <button className="quiet" type="button" onClick={review}>
                    {copy.review}
                  </button>
                )}
                {exit}
              </div>
            </Rehearsal>
          </main>
        ) : ready && changing ? (
          <ChangePartner
            scene={scene}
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
          <main className="focus" aria-label={copy.rehearsal}>
            {(ready || speaking) && <AppLogo />}
            {closing && <p role="status">{copy.ending}</p>}
            {(checking || phase.kind === "feedback") && (
              <>
                <p role="status">{checking ? copy.checkingAudio : copy.waitingForFeedback}</p>
                <div className="turn">
                  <button type="button" className="quiet" onClick={checking ? discard : review}>
                    {checking ? copy.discard : copy.stopWaiting}
                  </button>
                </div>
              </>
            )}
            {speaking && (
              <>
                {phase.line && (!phase.input || captions) && (
                  <p className="spoken-line" dir="auto">
                    {phase.line}
                  </p>
                )}
                <div className="turn">
                  <p className="self-start" role="status">
                    {phase.speaking ? copy.speaking : copy.waitingForReply}
                  </p>
                  <div className="call-controls partner-speaking">
                    <IconButton
                      label={copy.stop}
                      title={copy.stopHint}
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
                <StepTitle>{phase.line || copy.yourTurn}</StepTitle>
                {phase.error && <p role="alert">{phase.error}</p>}
                <TurnActions
                  active={mic}
                  online={online}
                  exit={exit}
                  settingsButton={trigger}
                  openSettings={() => {
                    changeView(() => editPartner(true));
                  }}
                  device={device}
                  selectDevice={select}
                  turn={{
                    mode: partner.mode,
                    patience: partner.patience,
                    camera,
                  }}
                  onActive={(active) => {
                    recording(active);
                  }}
                  onTake={(take) => recorded(take, partner.mode)}
                >
                  {answers.length === 6 && <p className="hint">{copy.replayLimit}</p>}
                </TurnActions>
              </>
            )}
          </main>
        )
      }
    </PracticeSession>
  );
}
