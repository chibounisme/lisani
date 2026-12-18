import type { ReactNode } from "react";
import { callMessages } from "../i18n/conversation";
import { useI18n } from "../i18n/useI18n";
import type { Answer } from "../practice/useAnswers";
import { changeView } from "../ui/changeView";
import { keyboardScroll } from "../ui/keyboardScroll";
import { PageHeader } from "../ui/PageHeader";
import { Player } from "../ui/Player";
import { useOnline } from "../ui/useOnline";

type Props = { children: ReactNode; answer: Answer; discard: () => void; confirm: () => void };

export function CheckWords({ children, answer, discard, confirm }: Props) {
  const { language } = useI18n();
  const copy = callMessages[language];
  const online = useOnline();
  return (
    <main className="page conversation-words">
      <PageHeader step title={copy.checkWords} />
      <div className="surface p-5">
        <Player take={answer.take} />
        <div className="transcript-check">
          <p className="quotation" dir="auto" ref={keyboardScroll}>
            {answer.text}
          </p>
        </div>
        <p className="hint">{online ? copy.transcriptOnly : copy.reconnectTranscript}</p>
        <div className="actions">
          <button type="button" className="secondary" onClick={discard}>
            {copy.discard}
          </button>
          <button
            type="button"
            className="primary"
            disabled={!online}
            onClick={() => changeView(confirm)}
          >
            {copy.sendTranscript}
          </button>
        </div>
      </div>
      <div className="actions justify-center">{children}</div>
    </main>
  );
}
