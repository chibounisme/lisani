import { Mic, Square } from "lucide-react";
import { use, useEffect, useRef, useState } from "react";
import { audio, type Span } from "../../desktop";
import { callMessages } from "../../i18n/conversation";
import { useI18n } from "../../i18n/useI18n";
import { QuitRequest } from "../../shell/useMenu";
import { Button } from "../../ui/Button";
import { Dialog } from "../../ui/Dialog";
import { messages } from "./messages";
import { LocalTake } from "./record";

type Props = {
  id: string;
  device: string | null;
  span: Span;
  phrase: string;
  pause: () => void;
  lock: (active: boolean) => void;
};
export function PrivateTake({ id, device, span, phrase, pause, lock }: Props) {
  const { language, actions } = useI18n();
  const copy = messages[language];
  const [stage, show] = useState<"confirm" | "opening" | "mic" | "saving" | "error">();
  const current = useRef<LocalTake>(undefined);
  const quit = use(QuitRequest);
  function start() {
    if (current.current) return;
    lock(true);
    show("opening");
    const take = new LocalTake(id, span, (e) => {
      current.current = undefined;
      show(e ? "error" : undefined);
      lock(false);
    });
    current.current = take;
    void take.start(device, () => show("mic"));
  }
  function cancel() {
    if (current.current) void current.current.stop(false);
    else show(undefined);
  }
  useEffect(() => {
    const stop = () => {
      void current.current?.stop(false);
    };
    const hide = () => {
      if (document.hidden) stop();
    };
    window.addEventListener("blur", stop);
    document.addEventListener("visibilitychange", hide);
    return () => {
      window.removeEventListener("blur", stop);
      document.removeEventListener("visibilitychange", hide);
      stop();
    };
  }, []);
  return (
    <>
      <Button
        variant="link"
        onClick={() => {
          pause();
          show("confirm");
        }}
      >
        <Mic />
        {copy.private}
      </Button>
      {stage &&
        (quit ? (
          <Dialog title={copy.quit} onClose={quit}>
            <div className="actions">
              <Button onClick={quit}>{actions.cancel}</Button>
              <Button
                variant="danger"
                onClick={async () => {
                  await current.current?.stop(false);
                  await audio.clear(true);
                }}
              >
                {callMessages[language].quit}
              </Button>
            </div>
          </Dialog>
        ) : (
          <Dialog title={copy.private} locked={stage === "saving"} onClose={cancel}>
            {stage === "confirm" && (
              <p>
                {copy.privateHelp} {copy.limit}
              </p>
            )}
            {phrase && (
              <p className="take-phrase" dir="auto">
                {phrase}
              </p>
            )}
            {stage === "error" && <p role="alert">{copy.error}</p>}
            {stage === "opening" && <p role="status">{copy.mic}</p>}
            {stage === "saving" && <p role="status">{copy.saving}</p>}
            <div className="actions">
              {stage !== "saving" && (
                <Button onClick={cancel}>{stage === "mic" ? copy.cancel : actions.cancel}</Button>
              )}
              {(stage === "confirm" || stage === "error") && (
                <Button variant="primary" onClick={start}>
                  {copy.start}
                </Button>
              )}
              {stage === "mic" && (
                <Button
                  variant="primary"
                  onClick={() => {
                    show("saving");
                    void current.current?.stop(true);
                  }}
                >
                  <Square />
                  {copy.stop}
                </Button>
              )}
            </div>
          </Dialog>
        ))}
    </>
  );
}
