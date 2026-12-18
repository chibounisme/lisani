import { type ReactNode, useLayoutEffect, useRef } from "react";
import { useEscape } from "../ui/useEscape";

type Props = {
  id: string;
  title: string;
  showTitle?: boolean;
  children: ReactNode;
  close: () => void;
};

export function SetupPanel({ id, title, showTitle, children, close }: Props) {
  const panel = useRef<HTMLElement>(null);
  useEscape(true, close);
  useLayoutEffect(() => {
    const section = panel.current;
    if (!section) return;
    const target =
      section.querySelector<HTMLElement>("input, select, button.primary") ??
      section.querySelector("button");
    target?.focus({ preventScroll: true });
    section.scrollIntoView({ block: "nearest" });
    let height = section.offsetHeight;
    const resize = new ResizeObserver(() => {
      const next = section.offsetHeight;
      if (next > height) section.scrollIntoView({ block: "nearest" });
      height = next;
    });
    resize.observe(section);
    return () => resize.disconnect();
  }, []);
  return (
    <section id={id} ref={panel} className="setup-panel" aria-label={title}>
      {showTitle && <h2>{title}</h2>}
      {children}
    </section>
  );
}
