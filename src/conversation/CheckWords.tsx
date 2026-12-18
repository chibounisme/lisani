import type { ReactNode } from "react";
import type { Answer } from "../practice/useAnswers";
import { changeView } from "../ui/changeView";
import { keyboardScroll } from "../ui/keyboardScroll";
import { PageHeader } from "../ui/PageHeader";
import { Player } from "../ui/Player";
import { useOnline } from "../ui/useOnline";

type Props = { children: ReactNode; answer: Answer; discard: () => void; confirm: () => void };

export function CheckWords({ children, answer, discard, confirm }: Props) {
  const online = useOnline();
  return (
    <main className="conversation-words">
      <PageHeader step title="Check your words" />
      <div className="surface p-5">
        <Player take={answer.take} />
        <p className="quotation" dir="auto" ref={keyboardScroll}>
          {answer.text}
        </p>
        <p className="hint">
          {online
            ? "Only this transcript goes to your partner. If it’s wrong, discard the recording and speak again."
            : "Reconnect to send the transcript."}
        </p>
        <div className="actions">
          <button type="button" className="secondary" onClick={discard}>
            Discard recording
          </button>
          <button
            type="button"
            className="primary"
            disabled={!online}
            onClick={() => changeView(confirm)}
          >
            Send transcript
          </button>
        </div>
      </div>
      <div className="actions justify-center">{children}</div>
    </main>
  );
}
