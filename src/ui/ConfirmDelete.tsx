import { type ReactNode, useId, useLayoutEffect, useRef } from "react";
import { useI18n } from "../i18n/useI18n";
import { usePauseNotices } from "./Notices";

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
  const heading = useId();
  const detail = useId();
  const back = useRef<HTMLButtonElement>(null);
  usePauseNotices();
  useLayoutEffect(() => {
    if (busy) return;
    back.current?.focus({ preventScroll: true });
    back.current?.closest("section")?.scrollIntoView({ block: "nearest" });
  }, [busy]);

  return (
    <section
      className="mt-4 grid w-full justify-items-center gap-2 text-center text-control text-balance"
      aria-labelledby={heading}
      aria-describedby={detail}
    >
      <h2 id={heading} dir="auto">
        {title}
      </h2>
      <p id={detail}>{children}</p>
      {error && <p role="alert">{error}</p>}
      <div className="actions mt-1 justify-center">
        <button ref={back} type="button" disabled={busy} className="secondary" onClick={cancel}>
          {actions.cancel}
        </button>
        <button type="button" disabled={busy} className="primary danger" onClick={confirm}>
          {label}
        </button>
      </div>
    </section>
  );
}
