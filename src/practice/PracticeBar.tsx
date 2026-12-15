import { X } from "lucide-react";
import { type ReactNode, useEffect, useEffectEvent, useState } from "react";
import { explain } from "../desktop";
import { actions } from "../i18n/messages";
import { useMenu } from "../shell/useMenu";
import { Dialog } from "../ui/Dialog";
import { stopSpeaking } from "../ui/ReadAloud";

type Props = {
  busy: boolean;
  children?: ReactNode;
  finish?: () => void;
  hasAnswers: boolean;
  close: (quit: boolean) => Promise<void>;
};

export function PracticeBar({ busy, hasAnswers, children, finish, close }: Props) {
  const [confirm, ask] = useState<"quit" | "end" | null>(null);
  const [error, report] = useState("");

  async function discard() {
    try {
      await close(confirm === "quit");
    } catch (e) {
      report(explain(e));
    }
  }

  function end() {
    if (busy) return;
    stopSpeaking();
    if (finish) finish();
    else if (hasAnswers) ask("end");
    else void discard();
  }

  const handleEscape = useEffectEvent((event: KeyboardEvent) => {
    if (busy || event.key !== "Escape" || event.isComposing || event.defaultPrevented) return;
    if (event.repeat) {
      event.preventDefault();
      return;
    }
    if (document.querySelector("dialog[open]")) return;
    // Keep the same keypress from cancelling the dialog it opens.
    event.preventDefault();
    end();
  });
  useEffect(() => {
    const keyDown = (event: KeyboardEvent) => handleEscape(event);
    window.addEventListener("keydown", keyDown);
    return () => window.removeEventListener("keydown", keyDown);
  }, []);

  useMenu((action) => {
    if (action !== "quit") return;
    if (busy) {
      report("Finish the current step before quitting.");
      return;
    }
    stopSpeaking();
    ask("quit");
  });

  return (
    <>
      <header className="toolbar" data-tauri-drag-region="">
        {children}
        {finish ? (
          <button type="button" className="quiet" disabled={busy} onClick={end}>
            End conversation
          </button>
        ) : (
          <button
            type="button"
            className="icon"
            title={actions.end}
            aria-label={actions.end}
            disabled={busy}
            onClick={end}
          >
            <X />
          </button>
        )}
      </header>
      {error && !confirm && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {confirm && (
        <Dialog
          title={confirm === "quit" ? "Quit Lisani?" : "End this practice?"}
          onClose={() => ask(null)}
        >
          <p>Unsaved recordings and text will be discarded.</p>
          {error && <p role="alert">{error}</p>}
          <div className="actions">
            <button type="button" className="secondary" onClick={() => ask(null)}>
              {actions.continue}
            </button>
            <button type="button" className="primary danger" onClick={discard}>
              {confirm === "quit" ? "Discard and quit" : "Discard session"}
            </button>
          </div>
        </Dialog>
      )}
    </>
  );
}
