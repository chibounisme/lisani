import type { ReactNode } from "react";
import { callMessages } from "../i18n/conversation";
import { useI18n } from "../i18n/useI18n";
import { StepTitle } from "../ui/StepTitle";

export function FailedTurn({
  error,
  unsent,
  back,
  children,
}: {
  error: string;
  unsent?: boolean;
  back: () => void;
  children: ReactNode;
}) {
  const { language } = useI18n();
  const copy = callMessages[language];
  return (
    <>
      <StepTitle>{copy.ended}</StepTitle>
      <p role="alert">{error}</p>
      {!unsent && <p className="hint">{copy.mayHaveSent}</p>}
      <div className="turn">
        <div className="call-controls">
          <button type="button" className="secondary" onClick={back}>
            {copy.back}
          </button>
          {children}
        </div>
      </div>
    </>
  );
}
