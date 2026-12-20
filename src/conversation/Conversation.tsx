import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from "react";
import { callMessages } from "../i18n/conversation";
import { useI18n } from "../i18n/useI18n";
import { PracticeSession } from "../practice/PracticeSession";
import { AppLogo } from "../ui/AppLogo";
import { changeView } from "../ui/changeView";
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
import { useCallCamera } from "./useCallCamera";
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
  const { phase, setup, answers, start, recorded, discard, end, client } = conversation;
  const camera = useCallCamera(client);
  const [changing, editPartner] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const [muted, mute] = useState(false);
  const [mic, recording] = useState(false);
  const [device, select] = useState(settings.device);
  const { partner } = settings;
  const captions = settings.captions;
  const hasAnswers = answers.length > 0;
  const ready = phase.kind === "ready";
  const speaking = phase.kind === "partner";
  const closing = phase.kind === "closing";
  const checking = phase.kind === "checking";
  const inCall = ready || speaking || checking;

  useLayoutEffect(() => {
    if (!ready) recording(false);
    if (phase.kind === "ready" && phase.error) mute(true);
  }, [ready, phase]);
  const expire = useEffectEvent(conversation.expire);
  useEffect(() => {
    if (!ready || mic || (setup?.live && !muted)) return;
    const timer = setTimeout(expire, 180000);
    return () => clearTimeout(timer);
  }, [ready, mic, setup?.live, muted]);
  const preview = useRef<HTMLElement>(null);
  const review = () => void end("review");
  const session = useRef<HTMLDivElement>(null);
  const [reviewStep, setStep] = useState<ReviewStep>();
  const step = reviewStep ?? (partner.review ? "review" : "finish");

  function callAction() {
    if (phase.kind === "feedback") return "waiting";
    if (phase.kind === "failed") return "setup";
    if (!ready && !speaking && !checking) return;
    if (!hasAnswers) return "today";
    return ready && phase.followUp && online ? "feedback" : "review";
  }

  return (
    <PracticeSession
      ref={session}
      busy={mic || closing || checking || (phase.kind === "review" && step !== "review")}
      hasAnswers={hasAnswers}
      close={conversation.close}
      call={callAction()}
      endCall={end}
    >
      {(exit, paused) =>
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
              start={(config, selection) =>
                changeView(() => {
                  if (!preview.current) return;
                  update(selection);
                  mute(false);
                  start(config, scene);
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
                mute(false);
                start(config, next);
              });
            }}
          />
        ) : (
          <main className="focus" aria-label={copy.rehearsal}>
            {inCall && <AppLogo />}
            {closing && <p role="status">{copy.ending}</p>}
            {phase.kind === "feedback" && (
              <>
                <p role="status">{copy.waitingForFeedback}</p>
                <div className="turn">
                  <button type="button" className="quiet" onClick={review}>
                    {copy.stopWaiting}
                  </button>
                </div>
              </>
            )}
            {speaking && phase.line && (!phase.input || captions) && (
              <p className="spoken-line" dir="auto">
                {phase.line}
              </p>
            )}
            {ready && <StepTitle>{phase.line || copy.yourTurn}</StepTitle>}
            {ready && phase.error && (!setup?.live || muted) && <p role="alert">{phase.error}</p>}
            {checking && (
              <p className="spoken-line" dir="auto">
                {phase.prompt.line || copy.yourTurn}
              </p>
            )}
            {phase.kind === "failed" && (
              <FailedTurn error={phase.error} unsent={phase.unsent}>
                {exit}
              </FailedTurn>
            )}
            {inCall && setup && client && (
              <TurnActions
                client={client}
                muted={muted}
                mute={mute}
                paused={paused}
                camera={camera}
                active={mic}
                waiting={!ready}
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
                  camera: camera.enabled,
                }}
                onActive={(active) => {
                  recording(active);
                }}
                onTake={(take) => recorded(take, partner.mode)}
              >
                {ready && answers.length === 6 && <p className="hint">{copy.replayLimit}</p>}
                {speaking && (
                  <p role="status">{phase.speaking ? copy.speaking : copy.waitingForReply}</p>
                )}
                {checking && !setup.live && (
                  <div className="actions justify-center">
                    <p role="status">{copy.checkingAudio}</p>
                    <button type="button" className="quiet" onClick={discard}>
                      {copy.discard}
                    </button>
                  </div>
                )}
              </TurnActions>
            )}
          </main>
        )
      }
    </PracticeSession>
  );
}
