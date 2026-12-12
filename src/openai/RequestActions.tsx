import { actions } from "../i18n/messages";

type Props = {
  kind: "text" | "recording";
  pending: boolean;
  disabled?: boolean;
  close: () => void;
  send: () => void;
};

export function RequestActions({ kind, pending, disabled, close, send }: Props) {
  const text = kind === "text";
  const label = text ? "Send this text" : "Send this recording";
  const progress = text ? "Asking…" : "Transcribing…";
  return (
    <>
      {pending && (
        <p className="hint" role="status">
          If you stop waiting, Lisani ignores the reply. OpenAI may still charge for this request.
        </p>
      )}
      <div className="actions">
        <button type="button" className="secondary" onClick={close}>
          {pending ? "Stop waiting" : actions.cancel}
        </button>
        <button type="button" className="primary" disabled={pending || disabled} onClick={send}>
          {pending ? progress : label}
        </button>
      </div>
    </>
  );
}
