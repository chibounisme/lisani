import { StepTitle } from "../ui/StepTitle";

export function FailedTurn({
  error,
  unsent,
  back,
}: {
  error: string;
  unsent?: boolean;
  back: () => void;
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
      <button type="button" className="primary" onClick={back}>
        Back to setup
      </button>
    </>
  );
}
