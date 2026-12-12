function focus(heading: HTMLHeadingElement | null) {
  heading?.focus({ preventScroll: true });
}

export function StepTitle({ children, listener }: { children: string; listener?: string }) {
  return (
    <h1 dir="auto" tabIndex={-1} ref={focus} aria-live="polite">
      {children}
      {listener && (
        <span className="listener" dir="auto">
          You’re speaking to <bdi>{listener}</bdi>.
        </span>
      )}
    </h1>
  );
}
