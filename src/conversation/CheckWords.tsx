import { type ReactNode, useEffect, useRef, useState } from "react";
import type { Answer } from "../practice/useAnswers";
import { PageHeader } from "../ui/PageHeader";
import { Player } from "../ui/Player";
import { useOnline } from "../ui/useOnline";
import { replyIssue } from "./api";

export function CheckWords({
  children,
  answer,
  note,
  submit,
}: {
  children: ReactNode;
  answer: Answer;
  note?: string;
  submit: (text?: string) => Promise<void>;
}) {
  const online = useOnline();
  const [text, set] = useState(answer.text);
  const [busy, wait] = useState(false);
  const field = useRef<HTMLTextAreaElement>(null);
  const issue = replyIssue(text);
  useEffect(() => field.current?.focus(), []);
  async function send(value?: string) {
    if (busy) return;
    wait(true);
    try {
      await submit(value);
    } finally {
      wait(false);
    }
  }
  return (
    <main className="conversation-words">
      <PageHeader step title={answer.take ? "Check your words" : "Type a reply"} />
      <div className="surface p-5">
        {answer.take && <Player take={answer.take} />}
        {note && (
          <p role="status" className="hint">
            {note}
          </p>
        )}
        <label className="field">
          <span className="sr-only">Your reply</span>
          <textarea
            ref={field}
            dir="auto"
            rows={5}
            maxLength={2048}
            aria-invalid={!!issue}
            aria-describedby={issue ? "reply-issue" : undefined}
            value={text}
            onChange={(event) => set(event.target.value)}
          />
        </label>
        {issue ? (
          <p id="reply-issue" role="alert">
            {issue}
          </p>
        ) : (
          <p className="hint">
            {online ? "Only these words will be sent." : "Reconnect to send your reply."}
          </p>
        )}
        <div className="actions">
          <button type="button" className="secondary" disabled={busy} onClick={() => void send()}>
            {answer.take ? "Discard recording" : "Cancel"}
          </button>
          <button
            type="button"
            className="primary"
            disabled={!online || busy || !text.trim() || !!issue}
            onClick={() => void send(text.trim())}
          >
            Send reply
          </button>
        </div>
      </div>
      <div className="actions mt-3 justify-center">{children}</div>
    </main>
  );
}
