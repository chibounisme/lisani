import { type ReactNode, useLayoutEffect, useRef } from "react";
import { useI18n } from "../i18n/useI18n";
import { Button } from "./Button";
import { Dialog } from "./Dialog";

export type DeleteActions = {
  busy: boolean;
  error?: string;
  cancel: () => void;
  confirm: () => void;
};

export function ConfirmDelete({
  title,
  label,
  children,
  busy,
  error,
  cancel,
  confirm,
}: DeleteActions & { title: string; label: string; children: ReactNode }) {
  const { actions } = useI18n();
  const back = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    if (!busy) back.current?.focus({ preventScroll: true });
  }, [busy]);
  return (
    <Dialog title={title} locked={busy} onClose={cancel}>
      <p>{children}</p>
      {error && <p role="alert">{error}</p>}
      <div className="actions">
        <Button ref={back} disabled={busy} onClick={cancel}>
          {actions.cancel}
        </Button>
        <Button variant="danger" disabled={busy} onClick={confirm}>
          {label}
        </Button>
      </div>
    </Dialog>
  );
}
