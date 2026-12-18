import { type ReactNode, useLayoutEffect, useRef } from "react";
import { useEscape } from "../ui/useEscape";

type Props = {
  id: string;
  title: string;
  children: ReactNode;
  close: () => void;
};

export function SetupPanel({ id, title, children, close }: Props) {
  const panel = useRef<HTMLElement>(null);
  useEscape(true, close);
  useLayoutEffect(() => {
    const section = panel.current;
    section?.querySelector<HTMLElement>("input")?.focus({ preventScroll: true });
    section?.scrollIntoView({ block: "nearest" });
  }, []);
  return (
    <section id={id} ref={panel} className="setup-panel" aria-label={title}>
      <div className="bar">
        <h2>{title}</h2>
        <button type="button" className="link" onClick={close}>
          Done
        </button>
      </div>
      {children}
    </section>
  );
}
