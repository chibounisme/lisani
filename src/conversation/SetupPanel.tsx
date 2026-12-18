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
    if (!section) return;
    const target =
      section.querySelector<HTMLElement>("input, select, button.primary") ??
      section.querySelector("button");
    target?.focus({ preventScroll: true });
    const resize = new ResizeObserver(() => section.scrollIntoView({ block: "nearest" }));
    resize.observe(section);
    return () => resize.disconnect();
  }, []);
  return (
    <section id={id} ref={panel} className="setup-panel" aria-label={title}>
      <h2>{title}</h2>
      {children}
    </section>
  );
}
