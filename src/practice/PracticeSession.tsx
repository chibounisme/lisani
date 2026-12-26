import { PhoneOff, Trash2 } from "lucide-react";
import {
  type ReactNode,
  type Ref,
  useContext,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { callMessages } from "../i18n/conversation";
import { recording } from "../i18n/Recording";
import { useI18n } from "../i18n/useI18n";
import { QuitRequest } from "../shell/useMenu";
import { Button } from "../ui/Button";
import { Dialog } from "../ui/Dialog";
import { WindowDrag } from "../ui/WindowDrag";

type HangUp = "review" | "feedback" | "today";
type Confirmation = "quit" | "end" | "blocked" | "retry" | { hangUp: HangUp };

type Props = {
  busy: boolean;
  children: (exit: ReactNode, paused: boolean, leave: () => void) => ReactNode;
  ref?: Ref<HTMLDivElement>;
  call?: HangUp | "waiting" | "failed" | "setup";
  endCall: (destination: "setup" | "review" | "feedback") => void;
  hasAnswers: boolean;
  close: (quit: boolean) => Promise<void>;
};

export function PracticeSession({ ref, busy, hasAnswers, children, call, endCall, close }: Props) {
  const { language, actions, explain } = useI18n();
  const copy = callMessages[language];
  const [confirm, ask] = useState<Confirmation | null>(null);
  const [error, report] = useState("");
  const [closing, setClosing] = useState(false);

  const trigger = useRef<HTMLButtonElement>(null);
  const cancelButton = useRef<HTMLButtonElement>(null);
  const returningToCall = useRef(false);
  useLayoutEffect(() => {
    if (error || confirm === "quit") cancelButton.current?.focus();
    if (!confirm && returningToCall.current) {
      returningToCall.current = false;
      trigger.current?.focus({ preventScroll: true });
    }
  }, [confirm, error]);

  function cancel() {
    report("");
    ask(null);
  }

  function dismissHangUp() {
    // Wait until the modal is gone and the call controls are no longer inert.
    returningToCall.current = true;
    cancel();
  }

  async function discard() {
    // A quit choice opened during feedback still applies after Finish appears behind it.
    if (closing || (busy && confirm !== "quit")) return;
    setClosing(true);
    report("");
    try {
      await close(confirm === "quit");
    } catch (e) {
      report(explain(e));
      setClosing(false);
    }
  }

  function leave() {
    if (busy || closing) return;
    cancel();
    if (hasAnswers) endCall("review");
    else void discard();
  }

  function end() {
    if (busy || closing) return;
    report("");
    if (call === "waiting" || call === "setup" || call === "failed") leave();
    else if (call) ask({ hangUp: call });
    else if (!hasAnswers) void discard();
    else ask("end");
  }

  let hangUp: HangUp | undefined;
  if (confirm && typeof confirm === "object") {
    // A late reply or reconnect must never add a paid request to an open prompt.
    if (call === "feedback") hangUp = confirm.hangUp;
    else if (call === "review" || call === "today") hangUp = call;
    else if (call === "failed") hangUp = hasAnswers ? "review" : "today";
  }

  function confirmHangUp() {
    if (!hangUp || busy || closing) return;
    cancel();
    if (hangUp === "today") void discard();
    else endCall(hangUp);
  }

  const handleEscape = useEffectEvent((event: KeyboardEvent) => {
    if (busy || closing || event.key !== "Escape" || event.isComposing || event.defaultPrevented)
      return;
    if (document.querySelector("dialog[open]")) return;
    event.preventDefault();
    if (!event.repeat) {
      trigger.current?.focus();
      end();
    }
  });
  useEffect(() => {
    const keyDown = (event: KeyboardEvent) => handleEscape(event);
    window.addEventListener("keydown", keyDown);
    return () => window.removeEventListener("keydown", keyDown);
  }, []);

  const acknowledgeQuit = useContext(QuitRequest);
  useLayoutEffect(() => {
    if (!busy && confirm === "blocked") ask(null);
    if (!acknowledgeQuit) return;
    acknowledgeQuit();
    if (closing) return;
    report("");
    ask(busy ? "blocked" : "quit");
  }, [acknowledgeQuit, busy, closing, confirm]);

  const exit =
    call === "failed" ? (
      <>
        <Button disabled={closing} onClick={leave}>
          {hasAnswers ? copy.review : copy.back}
        </Button>
        <Button variant="primary" disabled={closing} onClick={() => ask("retry")}>
          {recording[language].tryAgain}
        </Button>
      </>
    ) : call ? (
      <Button
        variant="danger"
        aria-haspopup="dialog"
        ref={trigger}
        className="end-call"
        disabled={busy || closing}
        onClick={end}
      >
        <PhoneOff /> {copy.endCall}
      </Button>
    ) : (
      <Button
        variant="link"
        ref={trigger}
        className="text-danger"
        disabled={busy || closing}
        onClick={end}
      >
        <Trash2 /> {copy.discard}
      </Button>
    );
  return (
    <div className="session conversation">
      <WindowDrag />
      <div className="session-content" ref={ref}>
        {children(exit, !!acknowledgeQuit || !!confirm || closing, leave)}
      </div>
      {(confirm === "blocked" || (error && !confirm)) && (
        <p role="alert" className="error">
          {confirm === "blocked" ? copy.finishBeforeQuit : error}
        </p>
      )}
      {hangUp && (
        <Dialog title={copy.hangUpPrompt} onClose={dismissHangUp}>
          <p>{copy.hangUpDetail[hangUp]}</p>
          <div className="actions">
            <Button onClick={dismissHangUp}>{actions.cancel}</Button>
            {hangUp === "feedback" && <Button onClick={leave}>{copy.skipFeedback}</Button>}
            <Button variant={hangUp === "feedback" ? "primary" : "danger"} onClick={confirmHangUp}>
              {hangUp === "feedback" ? copy.getFeedback : copy.endCall}
            </Button>
          </div>
        </Dialog>
      )}
      {confirm === "retry" && (
        <Dialog title={copy.retryPrompt} onClose={cancel}>
          <p>{hasAnswers ? copy.retryDetail : copy.mayHaveSent}</p>
          <div className="actions">
            <Button onClick={cancel}>{actions.cancel}</Button>
            {hasAnswers && <Button onClick={leave}>{copy.review}</Button>}
            <Button
              variant="primary"
              onClick={() => {
                cancel();
                endCall("setup");
              }}
            >
              {copy.restart}
            </Button>
          </div>
        </Dialog>
      )}
      {(confirm === "quit" || confirm === "end") && (
        <Dialog
          title={confirm === "quit" ? copy.quitPrompt : copy.discardPrompt}
          locked={closing}
          onClose={cancel}
        >
          <p>{confirm === "quit" ? copy.quitWarning : copy.discardDetail}</p>
          {error && <p role="alert">{error}</p>}
          <div className="actions">
            <Button ref={cancelButton} disabled={closing} onClick={cancel}>
              {actions.cancel}
            </Button>
            <Button variant="danger" disabled={closing} onClick={discard}>
              {confirm === "quit" ? copy.quit : copy.discard}
            </Button>
          </div>
        </Dialog>
      )}
    </div>
  );
}
