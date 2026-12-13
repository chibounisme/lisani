import { X } from "lucide-react";
import { type ReactNode, useId, useLayoutEffect, useRef } from "react";
import { actions } from "../i18n/messages";
import { usePauseNotices } from "./Notices";

export function Dialog({
  title,
  locked = false,
  onClose,
  children,
}: {
  title: string;
  locked?: boolean;
  onClose: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  usePauseNotices();
  const titleId = useId();
  useLayoutEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    // Closing before removal lets the browser restore focus to the opener.
    return () => dialog?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        if (!locked) onClose();
      }}
    >
      <div className="bar">
        <h2 id={titleId}>{title}</h2>
        <button
          type="button"
          disabled={locked}
          className="icon"
          onClick={onClose}
          aria-label={actions.close}
        >
          <X />
        </button>
      </div>
      {children}
    </dialog>
  );
}
