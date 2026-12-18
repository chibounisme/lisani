import { type ReactNode, useEffectEvent, useId, useLayoutEffect, useRef } from "react";
import { usePauseNotices } from "./Notices";
import "../styles/popover.css";

type Props = {
  title: string;
  label?: string;
  closeLabel?: string;
  className: string;
  trigger: ReactNode;
  children: ReactNode;
  open: boolean;
  toggle: (open: boolean) => void;
  disabled?: boolean;
};

export function Popover({
  title,
  label,
  closeLabel = "Done",
  trigger,
  className,
  children,
  open,
  toggle,
  disabled,
}: Props) {
  const id = useId();
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLElement>(null);
  usePauseNotices(open);

  function dismiss() {
    toggle(false);
    button.current?.focus({ preventScroll: true });
  }
  const closeWithEscape = useEffectEvent(dismiss);
  const leave = useEffectEvent(() => toggle(false));

  useLayoutEffect(() => {
    const anchor = button.current;
    const popup = panel.current;
    if (!open || !anchor || !popup) return;
    popup.showPopover?.();

    let side: "above" | "below" | undefined;
    function position() {
      if (!anchor || !popup) return;
      const rect = anchor.getBoundingClientRect();
      const gap = 8;
      const inset = 12;
      const above = rect.top - gap;
      const below = window.innerHeight - rect.bottom - gap;
      const rtl = getComputedStyle(anchor).direction === "rtl";
      const left = rtl ? rect.right - popup.offsetWidth : rect.left;
      popup.style.left = `${Math.max(inset, Math.min(left, window.innerWidth - popup.offsetWidth - inset))}px`;
      const room = 220;
      if (!side || (side === "above" ? above : below) < room) {
        const fitsBelow = below >= Math.max(room, popup.scrollHeight + inset);
        side = fitsBelow || below > above ? "below" : "above";
      }
      popup.style.maxHeight = `${(side === "above" ? above : below) - inset}px`;
      popup.style.top = side === "above" ? "auto" : `${rect.bottom + gap}px`;
      popup.style.bottom = side === "above" ? `${window.innerHeight - above}px` : "auto";
      popup.dataset.side = side;
    }

    function outside(event: Event) {
      const target = event.target;
      if (!(target instanceof Node) || anchor?.contains(target) || popup?.contains(target)) return;
      // WebKit can focus the scroll container when a button inside the panel is clicked.
      if (event.type === "focusin" && target.contains(popup)) return;
      if (!document.querySelector("dialog[open]")) leave();
    }
    function key(event: KeyboardEvent) {
      if (event.key !== "Escape" || event.isComposing || document.querySelector("dialog[open]"))
        return;
      event.preventDefault();
      closeWithEscape();
    }
    position();
    const initial =
      popup.querySelector<HTMLElement>('[aria-pressed="true"], input, select') ??
      popup.querySelector<HTMLElement>(".popover-content button");
    initial?.focus({ preventScroll: true });
    const resize = new ResizeObserver(position);
    resize.observe(anchor);
    resize.observe(popup);
    window.addEventListener("resize", position);
    document.addEventListener("scroll", position, true);
    document.addEventListener("pointerdown", outside, true);
    document.addEventListener("focusin", outside);
    document.addEventListener("keydown", key);
    return () => {
      resize.disconnect();
      window.removeEventListener("resize", position);
      document.removeEventListener("scroll", position, true);
      document.removeEventListener("pointerdown", outside, true);
      document.removeEventListener("focusin", outside);
      document.removeEventListener("keydown", key);
    };
  }, [open]);

  return (
    <>
      <button
        type="button"
        className={className}
        ref={button}
        aria-label={label}
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        disabled={disabled}
        onClick={() => toggle(!open)}
      >
        {trigger}
      </button>
      {open && (
        <section id={id} ref={panel} popover="manual" className="popover" aria-label={title}>
          <div className="popover-head">
            <h2>{title}</h2>
            <button type="button" className="link" onClick={dismiss}>
              {closeLabel}
            </button>
          </div>
          <div className="popover-content">{children}</div>
        </section>
      )}
    </>
  );
}
