import type { ReactNode } from "react";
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
  return (
    <>
      <StepTitle>Conversation ended</StepTitle>
      <p role="alert">{error}</p>
      {!unsent && (
        <p className="hint">
          The request may have reached OpenAI. Check usage before trying again.
        </p>
      )}
      <div className="turn">
        <div className="call-controls">
          <button type="button" className="secondary" onClick={back}>
            Back to setup
          </button>
          {children}
        </div>
      </div>
    </>
  );
}
