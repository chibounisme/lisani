import { Settings } from "lucide-react";
import type { ReactNode, Ref } from "react";

type Props = {
  settingsButton: Ref<HTMLButtonElement>;
  openSettings: () => void;
  feedback?: () => void;
  textPartner: boolean;
  answerLimit: boolean;
  children: ReactNode;
};

export function TurnActions({
  settingsButton,
  openSettings,
  feedback,
  textPartner,
  answerLimit,
  children,
}: Props) {
  return (
    <>
      <div className="actions justify-center">
        <button
          type="button"
          className="quiet"
          aria-label="OpenAI settings"
          title="OpenAI settings"
          ref={settingsButton}
          onClick={openSettings}
        >
          <Settings />
        </button>
        {children}
      </div>
      {feedback && (
        <div className="feedback-choice">
          <button
            type="button"
            className="link"
            aria-describedby="feedback-cost"
            onClick={feedback}
          >
            End with feedback
          </button>
          <span id="feedback-cost" className="hint">
            One extra paid reply ·{" "}
            {textPartner ? "Resends the full approved dialogue" : "Reviews this conversation"}
          </span>
        </div>
      )}
      {answerLimit && (
        <p className="hint">Replay keeps the last six answers. Review covers this conversation.</p>
      )}
    </>
  );
}
