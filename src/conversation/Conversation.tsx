import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from "react";
import { callMessages } from "../i18n/conversation";
import { useI18n } from "../i18n/useI18n";
import { PracticeSession } from "../practice/PracticeSession";
import { Button } from "../ui/Button";
import { StepTitle } from "../ui/StepTitle";
import { useOnline } from "../ui/useOnline";
import type { Scene } from "./api";
import { CallAccess } from "./CallAccess";
import { CallSettings } from "./CallSettings";
import { ConversationReview, type ReviewStep } from "./ConversationReview";
import { FailedTurn } from "./FailedTurn";
import type { Options } from "./partners";
import { TurnActions } from "./TurnActions";
import { useCallCamera } from "./useCallCamera";
import type { useConversation } from "./useConversation";

function CallHeader({ title }: { title: string }) {
  const { format } = useI18n();
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    const start = performance.now();
    const id = setInterval(() => setElapsed(performance.now() - start), 1000);
    return () => clearInterval(id);
  }, []);
  return (
    <header className="call-header">
      <strong dir="auto">{title}</strong>
      <span dir="ltr">{format.duration(elapsed)}</span>
    </header>
  );
}

export function Conversation({
  scene,
  title,
  conversation,
  settings,
  update,
}: Options & {
  scene: Scene;
  title: string;
  conversation: ReturnType<typeof useConversation>;
}) {
  const { language } = useI18n();
  const copy = callMessages[language];
  const online = useOnline();
  const { phase, setup, answers, start, recorded, discard, end, client } = conversation;
  const camera = useCallCamera(client);
  const [changing, editSettings] = useState(false);
  const [muted, mute] = useState(false);
  const [mic, recording] = useState(false);
  const [device, select] = useState(settings.device);
  const { partner, captions } = settings;
  const hasAnswers = answers.length > 0;
  const ready = phase.kind === "ready";
  const speaking = phase.kind === "partner";
  const closing = phase.kind === "closing";
  const checking = phase.kind === "checking";
  const inCall = ready || speaking || checking;

  useLayoutEffect(() => {
    if (!ready) {
      recording(false);
      editSettings(false);
    }
    if (phase.kind === "ready" && phase.error) mute(true);
  }, [ready, phase]);
  const expire = useEffectEvent(conversation.expire);
  useEffect(() => {
    if (!ready || mic || (setup?.live && !muted)) return;
    const timer = setTimeout(expire, 180000);
    return () => clearTimeout(timer);
  }, [ready, mic, setup?.live, muted]);

  const session = useRef<HTMLDivElement>(null);
  const [reviewStep, setStep] = useState<ReviewStep>();
  const step = reviewStep ?? (partner.review ? "review" : "finish");

  function callAction() {
    if (phase.kind === "feedback") return "waiting";
    if (phase.kind === "failed" || phase.kind === "setup") return phase.kind;
    if (!inCall) return;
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
      {(exit, paused, leave) =>
        phase.kind === "review" ? (
          <ConversationReview
            session={session}
            step={step}
            setStep={setStep}
            conversation={conversation}
            feedback={phase.feedback}
            captions={captions}
            summaryByDefault={settings.history}
            retry={() => void end("setup")}
          >
            {exit}
          </ConversationReview>
        ) : phase.kind === "setup" ? (
          <CallAccess
            device={device}
            selectDevice={select}
            settings={settings}
            paused={paused}
            cancel={leave}
            start={(config, selection) => {
              if (selection.partner !== partner) update(selection);
              setStep(undefined);
              mute(false);
              start(config, scene);
            }}
          />
        ) : (
          <main className="focus" aria-label={copy.rehearsal}>
            {inCall && <CallHeader title={title} />}
            {closing && <p role="status">{copy.ending}</p>}
            {phase.kind === "feedback" && (
              <>
                <p role="status">{copy.waitingForFeedback}</p>
                <Button onClick={leave}>{copy.stopWaiting}</Button>
              </>
            )}
            {inCall && (
              <div className="call-prompt">
                {speaking && phase.line && (!phase.input || captions) && (
                  <p className="spoken-line" dir="auto">
                    {phase.line}
                  </p>
                )}
                {ready && <StepTitle>{phase.line || copy.yourTurn}</StepTitle>}
                {checking && (
                  <p className="spoken-line" dir="auto">
                    {phase.prompt.line || copy.yourTurn}
                  </p>
                )}
              </div>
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
                paused={paused || changing}
                camera={camera}
                active={mic}
                waiting={!ready}
                speaking={speaking && phase.speaking}
                online={online}
                exit={exit}
                openSettings={() => editSettings(true)}
                device={device}
                selectDevice={select}
                turn={{ mode: partner.mode, camera: camera.enabled }}
                onActive={recording}
                onTake={(take) => recorded(take, partner.mode)}
              >
                {ready && phase.error && (!setup.live || muted) && (
                  <p role="alert">{phase.error}</p>
                )}
                {ready && answers.length === 6 && <p className="hint">{copy.replayLimit}</p>}
                {speaking && (
                  <p role="status">{phase.speaking ? copy.speaking : copy.waitingForReply}</p>
                )}
                {checking && !setup.live && (
                  <div className="actions justify-center">
                    <p role="status">{copy.checkingAudio}</p>
                    <Button variant="link" onClick={discard}>
                      {copy.discard}
                    </Button>
                  </div>
                )}
              </TurnActions>
            )}
            {ready && changing && setup && (
              <CallSettings
                setup={setup}
                device={device}
                settings={settings}
                close={() => editSettings(false)}
                apply={(patch, next) => {
                  editSettings(false);
                  const save = () => {
                    update(patch);
                    if (patch.device !== undefined) select(patch.device);
                  };
                  if (!next) return save();
                  void end(() => {
                    save();
                    mute(false);
                    start(next, scene);
                  });
                }}
              />
            )}
          </main>
        )
      }
    </PracticeSession>
  );
}
