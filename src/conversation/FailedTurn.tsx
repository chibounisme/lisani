import type { ReactNode } from "react";
import { callMessages } from "../i18n/conversation";
import { useI18n } from "../i18n/useI18n";
import { StepTitle } from "../ui/StepTitle";

export function FailedTurn({
  error,
  unsent,
  children,
}: {
  error: string;
  unsent?: boolean;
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
        <div className="call-controls">{children}</div>
      </div>
    </>
  );
}
