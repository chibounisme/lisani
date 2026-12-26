import { memo, useEffect, useLayoutEffect, useRef, useState } from "react";
import { CallAccess } from "../conversation/CallAccess";
import { callMessages } from "../i18n/conversation";
import { practice } from "../i18n/practice";
import { recording } from "../i18n/Recording";
import { useI18n } from "../i18n/useI18n";
import { astra } from "../records/call";
import { Button } from "../ui/Button";
import { Dialog } from "../ui/Dialog";
import { WindowDrag } from "../ui/WindowDrag";
import { Controls } from "./Controls";
import { type RoomProps, type State, useRoom } from "./useRoom";

export function Room(props: RoomProps) {
  const room = useRoom(props);
  const { stage, settings, device, select, launch, quit, error, start, finish } = room;
  const { language, actions } = useI18n();
  const copy = practice[language];
  const exit = room.ending.current;
  const close = () => void finish();
  return (
    <div className="session">
      <WindowDrag />
      <div className="session-content">
        {stage === "gate" ? (
          <CallAccess
            title={launch.title}
            settings={settings}
            device={device}
            selectDevice={select}
            start={start}
            paused={!!quit}
            cancel={close}
          />
        ) : stage === "live" ? (
          <Call room={room} />
        ) : (
          <main className="focus">
            {(stage === "connecting" || stage === "ending") && (
              <p role="status">{stage === "ending" ? copy.loading : recording[language].opening}</p>
            )}
            {stage === "connecting" && (
              <Button onClick={() => finish("discard")}>{actions.cancel}</Button>
            )}
            {(stage === "failed" || stage === "unsaved") && (
              <>
                <p role="alert">{error}</p>
                {stage === "failed" ? (
                  <Button onClick={close}>{copy.leave}</Button>
                ) : (
                  <div className="actions">
                    {!exit.removal && (
                      <Button onClick={() => room.prompt("discard")}>{actions.end}</Button>
                    )}
                    <Button variant="primary" onClick={close}>
                      {exit.releasing
                        ? copy.retryClose
                        : exit.removal
                          ? copy.retryDelete
                          : copy.retrySave}
                    </Button>
                  </div>
                )}
              </>
            )}
          </main>
        )}
      </div>
      {stage !== "ending" && <Confirmation room={room} />}
    </div>
  );
}
function Call({ room }: { room: State }) {
  const { captions, devices, launch, current } = room;
  const { language, format } = useI18n();
  const text = practice[language];
  const copy = callMessages[language];
  const [time, tick] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => tick(current.current?.session.elapsedMs ?? 0), 500);
    return () => clearInterval(timer);
  }, [current]);
  const { camera, canvas, visible, muted } = devices;
  return (
    <main className="focus room" aria-label={copy.rehearsal}>
      <header className="call-header">
        {camera && (
          <div className="camera-preview">
            <canvas
              width={640}
              height={480}
              ref={canvas}
              role="img"
              aria-label={copy.selfView}
              hidden={!visible || muted}
            />
            {(!visible || muted) && (
              <p role="status">{muted ? copy.cameraPaused : copy.cameraStarting}</p>
            )}
          </div>
        )}
        <strong dir="auto">{launch.title}</strong>
        <span dir="ltr">{format.duration(time)}</span>
      </header>
      <div className="dialogue">
        <Caption speaker={text.partner} value={captions.partner} />
        <Caption speaker={text.you} value={captions.you} />
      </div>
      <Controls room={room} />
    </main>
  );
}

function follow(el: HTMLParagraphElement, bottom: { current: number }, reset = false) {
  // A new delta can arrive before WebKit delivers the previous scroll event.
  const atEnd = bottom.current - el.scrollTop < 5;
  bottom.current = Math.max(0, el.scrollHeight - el.clientHeight);
  if (reset || atEnd) el.scrollTop = bottom.current;
}

const Caption = memo(function Caption({ speaker, value }: { speaker: string; value: string }) {
  const line = useRef<HTMLParagraphElement>(null);
  const bottom = useRef(0);
  const previous = useRef("");
  useLayoutEffect(() => {
    const el = line.current;
    if (!el) return;
    const resize = new ResizeObserver(() => follow(el, bottom));
    resize.observe(el);
    return () => resize.disconnect();
  }, []);
  useLayoutEffect(() => {
    const element = line.current;
    if (!element) return;
    follow(element, bottom, !value.startsWith(previous.current));
    previous.current = value;
  }, [value]);
  return (
    <fieldset className="live-caption" aria-label={speaker} data-empty={!value}>
      <span>{value && speaker}</span>
      <p ref={line} dir="auto">
        {value}
      </p>
    </fieldset>
  );
});

function Confirmation({ room }: { room: State }) {
  const { panel, quit, prompt, finish, settings, accept } = room;
  const { language, actions } = useI18n();
  const copy = callMessages[language];
  const text = practice[language];
  const audio = settings.reviewer === astra;
  const cancel = () => prompt(undefined);
  if (quit)
    return (
      <Dialog key="quit" title={copy.quitPrompt} onClose={quit}>
        {room.current.current?.journal.hasContent && !room.ending.current.removal && (
          <p>{text.quit}</p>
        )}
        <div className="actions">
          <Button onClick={quit}>{actions.cancel}</Button>
          <Button variant="primary" onClick={() => finish("quit")}>
            {copy.quit}
          </Button>
        </div>
      </Dialog>
    );
  if (panel === "camera")
    return (
      <Dialog key="camera" title={copy.consent} onClose={cancel}>
        <p>
          {text.camera} {settings.reviewVideo && audio ? text.videoHelp : text.cameraPrivate}
        </p>
        <div className="actions">
          <Button onClick={cancel}>{actions.cancel}</Button>
          <Button variant="primary" onClick={accept}>
            {copy.cameraOn}
          </Button>
        </div>
      </Dialog>
    );
  if (panel === "discard")
    return (
      <Dialog key="discard" title={text.discardTitle} onClose={cancel}>
        <p>{text.discardBody}</p>
        <div className="actions">
          <Button onClick={cancel}>{actions.cancel}</Button>
          <Button variant="danger" onClick={() => finish("discard")}>
            {actions.end}
          </Button>
        </div>
      </Dialog>
    );
  if (panel !== "end") return null;
  const speech = room.current.current?.journal.hasSpeech;
  return (
    <Dialog key="end" title={copy.hangUpPrompt} onClose={cancel}>
      <p>{speech ? (audio ? text.endAudio : text.endText) : text.endEmpty}</p>
      <div className="actions">
        <Button onClick={cancel}>{actions.cancel}</Button>
        <Button variant="quiet" onClick={() => prompt("discard")}>
          {actions.end}
        </Button>
        <Button variant="primary" onClick={() => finish()}>
          {copy.endCall}
        </Button>
      </div>
    </Dialog>
  );
}
