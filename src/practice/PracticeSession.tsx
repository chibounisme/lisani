import { Phone } from "lucide-react";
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
import { flushSync } from "react-dom";
import { review as reviewMessages } from "../i18n/review";
import { useI18n } from "../i18n/useI18n";
import { QuitRequest } from "../shell/useMenu";
import { Dialog } from "../ui/Dialog";
import { IconButton } from "../ui/IconButton";
import { WindowDrag } from "../ui/WindowDrag";

type CallEnd = "setup" | "review" | "feedback";
type HangUp = CallEnd | "today";
type Confirmation = "quit" | "end" | "blocked" | { hangUp: HangUp };

type Props = {
  busy: boolean;
  children: (exit: ReactNode, paused: boolean) => ReactNode;
  ref?: Ref<HTMLDivElement>;
  call?: HangUp | "waiting";
  endCall: (destination: CallEnd) => void;
  hasAnswers: boolean;
  close: (quit: boolean) => Promise<void>;
};

export function PracticeSession({ ref, busy, hasAnswers, children, call, endCall, close }: Props) {
  const { language, actions, explain } = useI18n();
  const copy = reviewMessages[language];
  const [confirm, ask] = useState<Confirmation | null>(null);
  const [error, report] = useState("");
  const [closing, setClosing] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const choice = useRef<HTMLFieldSetElement>(null);
  const resume = useRef<HTMLButtonElement>(null);

  useLayoutEffect(() => {
    if (confirm !== "end" || closing) return;
    resume.current?.focus({ preventScroll: true });
    choice.current?.scrollIntoView({ block: "nearest" });
    function leave(event: Event) {
      if (event.target instanceof Node && !choice.current?.contains(event.target)) {
        ask(null);
        report("");
      }
    }
    // Collapsing on focus can move the next button between pointer down and click.
    document.addEventListener("click", leave, true);
    return () => document.removeEventListener("click", leave, true);
  }, [confirm, closing]);

  function cancel() {
    report("");
    flushSync(() => ask(null));
    if (confirm === "end" || hangUp) trigger.current?.focus();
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

  function end() {
    if (busy || closing) return;
    report("");
    if (call === "waiting") endCall("review");
    else if (call) ask({ hangUp: call });
    else if (!hasAnswers) void discard();
    else ask("end");
  }

  let hangUp: HangUp | undefined;
  if (confirm && typeof confirm === "object" && call !== "waiting") {
    // A late reply or reconnect must never add a paid request to an open prompt.
    hangUp = call === "feedback" ? confirm.hangUp : call;
  }

  function confirmHangUp() {
    if (!hangUp || busy || closing) return;
    ask(null);
    if (hangUp === "today") void discard();
    else endCall(hangUp);
  }

  const handleEscape = useEffectEvent((event: KeyboardEvent) => {
    if (busy || closing || event.key !== "Escape" || event.isComposing || event.defaultPrevented)
      return;
    if (document.querySelector("dialog[open]")) return;
    event.preventDefault();
    if (event.repeat) return;
    if (confirm === "end") cancel();
    else end();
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
    confirm === "end" ? (
      <fieldset
        ref={choice}
        className="actions justify-center py-1"
        aria-labelledby="end-practice"
        disabled={busy || closing}
      >
        <strong id="end-practice">{copy.discardPrompt}</strong>
        <button type="button" className="primary danger" onClick={discard}>
          {copy.discard}
        </button>
        <button type="button" className="secondary" ref={resume} onClick={cancel}>
          {actions.continue}
        </button>
        {error && <p role="alert">{error}</p>}
      </fieldset>
    ) : call ? (
      <IconButton
        label={copy.endCall}
        aria-haspopup="dialog"
        className="end-call"
        ref={trigger}
        disabled={busy || closing}
        onClick={end}
      >
        <Phone />
      </IconButton>
    ) : (
      <button
        type="button"
        className="quiet"
        ref={trigger}
        disabled={busy || closing}
        onClick={end}
      >
        {actions.end}
      </button>
    );
  return (
    <div className="session conversation">
      <WindowDrag />
      <div className="session-content" ref={ref}>
        {children(exit, !!confirm || closing)}
      </div>
      {(confirm === "blocked" || (error && !confirm)) && (
        <p role="alert" className="error">
          {confirm === "blocked" ? copy.finishBeforeQuit : error}
        </p>
      )}
      {hangUp && (
        <Dialog title={copy.hangUpPrompt} onClose={cancel}>
          <p>{copy.hangUpDetail[hangUp]}</p>
          <div className="actions">
            <button type="button" className="secondary" onClick={cancel}>
              {actions.cancel}
            </button>
            <button type="button" className="primary danger" onClick={confirmHangUp}>
              {copy.endCall}
            </button>
          </div>
        </Dialog>
      )}
      {confirm === "quit" && (
        <Dialog title={copy.quitPrompt} locked={closing} onClose={cancel}>
          <p>{copy.quitWarning}</p>
          {error && <p role="alert">{error}</p>}
          <div className="actions">
            <button type="button" className="secondary" disabled={closing} onClick={cancel}>
              {actions.continue}
            </button>
            <button type="button" className="primary danger" disabled={closing} onClick={discard}>
              {copy.discardQuit}
            </button>
          </div>
        </Dialog>
      )}
    </div>
  );
}
