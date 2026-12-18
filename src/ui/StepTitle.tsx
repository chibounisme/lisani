import type { ReactNode } from "react";

function focus(heading: HTMLHeadingElement | null) {
  heading?.focus({ preventScroll: true });
}

export function StepTitle({ children }: { children: ReactNode }) {
  return (
    <h1 dir="auto" tabIndex={-1} ref={focus} aria-live="polite">
      {children}
    </h1>
  );
}
