import { invoke } from "@tauri-apps/api/core";
import { useState } from "react";
import { format } from "../i18n/format";
import { Dialog } from "../ui/Dialog";
import {
  coachingEstimate,
  experiments,
  failure,
  keyStatus,
  matches,
  type Suggestion,
} from "./client";

type Props = { text: string; task: string };

export function Coach({ text, task }: Props) {
  if (!text.trim() || !task.trim()) return null;
  return <Review key={JSON.stringify([task, text])} text={text} task={task} />;
}

function Review({ text, task }: Props) {
  const [revision, preview] = useState<number>();
  const [suggestion, suggest] = useState<Suggestion>();
  const [skipped, skip] = useState(false);
  const [pending, wait] = useState(false);
  const [error, report] = useState("");

  async function open() {
    if (pending) return;
    skip(false);
    report("");
    if (text.length > 12000 || task.length > 1000) {
      report("Choose a shorter task or answer before sending.");
      return;
    }
    wait(true);
    try {
      const status = await keyStatus();
      if (status.storage === "none") {
        report("Add your OpenAI key in Settings to ask for a suggestion.");
        return;
      }
      preview(status.revision);
    } catch (err) {
      report(failure(err));
    } finally {
      wait(false);
    }
  }

  async function send() {
    if (pending || revision === undefined) return;
    wait(true);
    try {
      const result = await invoke<unknown>("request_coaching", {
        revision,
        task,
        text,
        confirmed: true,
      });
      if (matches(text, result)) suggest(result);
      else report("The suggestion didn’t match your words. Your answer is unchanged.");
    } catch (err) {
      report(failure(err));
    } finally {
      preview(undefined);
      wait(false);
    }
  }

  if (suggestion) {
    return (
      <div className="openai-advice">
        <h3>One idea from your wording</h3>
        <p className="quotation" dir="auto">
          “{suggestion.quote}”
        </p>
        <p>{experiments[suggestion.focus]}</p>
        <p className="hint">
          OpenAI picked this phrase from the text. It may have missed your meaning.
        </p>
        <div className="chips">
          <button
            type="button"
            className="link"
            onClick={() => {
              suggest(undefined);
              skip(true);
            }}
          >
            That’s not what I meant
          </button>
          <button type="button" className="quiet" onClick={() => suggest(undefined)}>
            Dismiss idea
          </button>
        </div>
      </div>
    );
  }

  return (
    <>
      <button type="button" className="link" onClick={open} disabled={pending}>
        Ask OpenAI for a suggestion
      </button>
      {skipped && (
        <p role="status">
          Idea dismissed. Keep your wording or correct it before asking again. Nothing else was
          sent.
        </p>
      )}
      {error && <p role="alert">{error}</p>}
      {revision !== undefined && (
        <Dialog
          title="Send this text to OpenAI?"
          locked={pending}
          onClose={() => preview(undefined)}
        >
          <div className="openai-preview">
            <p>
              GPT-6 Luna will look for one phrase to practice. Lisani sends the task and answer
              below with your API key and coaching instructions. Audio and other takes stay here.
            </p>
            <div>
              <h3>Task</h3>
              <p dir="auto">{task}</p>
            </div>
            <div>
              <h3>Your words</h3>
              <p className="quotation" dir="auto">
                {text}
              </p>
            </div>
            <p>
              Estimated API charge of US${format.dollars(coachingEstimate(text, task))}. Actual cost
              depends on tokens and current rates. Output is capped at 256 tokens.
            </p>
            <p className="hint">
              Lisani requests no saved response. OpenAI may keep text in abuse monitoring logs for
              up to 30 days by default.
            </p>
            <div className="actions">
              <button
                type="button"
                className="secondary"
                disabled={pending}
                onClick={() => preview(undefined)}
              >
                Cancel
              </button>
              <button type="button" className="primary" disabled={pending} onClick={send}>
                {pending ? "Asking…" : "Send this text"}
              </button>
            </div>
          </div>
        </Dialog>
      )}
    </>
  );
}
