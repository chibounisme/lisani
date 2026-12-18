import { type ReactNode, useLayoutEffect, useRef } from "react";
import { useEscape } from "../ui/useEscape";

type Props = {
  id: string;
  title: string;
  children: ReactNode;
  close: () => void;
  closeLabel?: string;
};

export function SetupPanel({ id, title, children, close, closeLabel = "Done" }: Props) {
  const panel = useRef<HTMLElement>(null);
  useEscape(true, close);
  useLayoutEffect(() => {
    const section = panel.current;
    section
      ?.querySelector<HTMLElement>("input, select, .microphone-setup button")
      ?.focus({ preventScroll: true });
    section?.scrollIntoView({ block: "nearest" });
  }, []);
  return (
    <section id={id} ref={panel} className="setup-panel" aria-label={title}>
      <div className="bar">
        <h2>{title}</h2>
        <button type="button" className="link" onClick={close}>
          {closeLabel}
        </button>
      </div>
      {children}
    </section>
  );
}
