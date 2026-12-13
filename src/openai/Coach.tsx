import { invoke } from "@tauri-apps/api/core";
import { AudioLines, Play } from "lucide-react";
import { useState } from "react";
import type { Span } from "../desktop";
import { format } from "../i18n/format";
import { Dialog } from "../ui/Dialog";
import { useAccess } from "./Access";
import { type CoachingInput, CoachPreview } from "./CoachPreview";
import { focusLabel, type Goal, matches, type Suggestion } from "./client";
import { ConnectKey } from "./OpenAISettings";
import { useRequest } from "./useRequest";

type Props = CoachingInput & { play: (span: Span) => void };

export function Coach({ text, task, timing, play }: Props) {
  const { status, busy } = useAccess();
  const [open, show] = useState(false);
  const [suggestion, suggest] = useState<Suggestion>();
  const [error, report] = useState("");
  const { pending, request, stopWaiting } = useRequest(report);
  const connected = status && status.storage !== "none";
  function close() {
    stopWaiting();
    show(false);
  }
  async function send(goal: Goal, withTiming: boolean) {
    if (!connected || pending) return;
    const selected = withTiming ? timing : undefined;
    await request(
      () =>
        invoke<unknown>("request_coaching", {
          revision: status.revision,
          task,
          text,
          goal,
          confirmed: true,
          timing: selected,
        }),
      (result) => {
        if (matches(text, result, goal, Boolean(selected?.gap))) suggest(result);
        else report("The suggestion didn’t match your words. Your answer is unchanged.");
      },
    );
    show(false);
  }

  function preview() {
    if (busy || pending) return;
    if (text.length > 12000 || task.length > 1000) {
      report("Choose a shorter task or answer before sending.");
      return;
    }
    report("");
    show(true);
  }

  const gap = suggestion?.moment === "gap" ? timing?.gap : undefined;
  return (
    <>
      {suggestion ? (
        <section className="openai-advice" aria-live="polite">
          <h2>{focusLabel(suggestion)}</h2>
          <blockquote dir="auto">“{suggestion.quote}”</blockquote>
          <p>{suggestion.insight}</p>
          {gap && (
            <button type="button" className="link" onClick={() => play(gap)}>
              <Play /> Replay pause at {format.duration(gap.startMs)}
            </button>
          )}
          <h3>Try this next</h3>
          <p>{suggestion.retry}</p>
          <div className="bar">
            <span className="hint">OpenAI can misread your meaning.</span>
            <button type="button" className="quiet" onClick={() => suggest(undefined)}>
              Dismiss
            </button>
          </div>
        </section>
      ) : null}
      <button
        className={suggestion ? "link" : "secondary"}
        type="button"
        aria-disabled={busy || pending}
        onClick={preview}
      >
        <AudioLines />
        {suggestion ? "Choose another focus" : "Analyze with AI"}
      </button>
      {error && <p role="alert">{error}</p>}
      {open && (
        <Dialog
          title={connected ? "Send to OpenAI?" : "Connect OpenAI"}
          locked={busy}
          onClose={close}
        >
          {connected ? (
            <CoachPreview
              task={task}
              text={text}
              timing={timing}
              pending={pending}
              close={close}
              send={send}
            />
          ) : (
            <>
              <p>
                Use your own paid API key for feedback. You’ll review the text and cost before
                sending anything.
              </p>
              <ConnectKey />
            </>
          )}
        </Dialog>
      )}
    </>
  );
}
