import { type ReactNode, useId, useLayoutEffect, useRef } from "react";
import { guidedSeconds, type useGuide } from "./useGuide";

type Props = { guide?: ReturnType<typeof useGuide>["guide"]; children: ReactNode };

// Keep phase and motion tied to the same monotonic clock, including after a pause.
export function BreathWave({ guide, children }: Props) {
  const gradient = useId();
  const guided = guide && (guide.phase === "in" || guide.phase === "out");
  const ring = useRef<SVGSVGElement>(null);
  const active = guided ? guide : undefined;
  const start = active?.start;
  const pace = active?.pace;
  const minutes = active?.minutes;
  const pausedAt = active?.paused ? active.now : undefined;
  useLayoutEffect(() => {
    if (start === undefined || !pace || !minutes) return;
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    let motion: Animation | undefined;
    function sync() {
      motion?.cancel();
      if (
        !ring.current ||
        reduced.matches ||
        document.hidden ||
        !pace ||
        !minutes ||
        start === undefined
      )
        return;
      motion = ring.current.animate([{ transform: "scale(.75)" }, { transform: "scale(1.1)" }], {
        duration: 1000 * pace,
        direction: "alternate",
        iterations: guidedSeconds({ minutes, pace }) / pace,
        easing: "ease-in-out",
      });
      if (pausedAt !== undefined) motion.pause();
      motion.currentTime = Math.max(0, (pausedAt ?? performance.now()) - start);
    }
    sync();
    reduced.addEventListener("change", sync);
    document.addEventListener("visibilitychange", sync);
    return () => {
      motion?.cancel();
      reduced.removeEventListener("change", sync);
      document.removeEventListener("visibilitychange", sync);
    };
  }, [start, pace, minutes, pausedAt]);
  return (
    <div className="breath-wave">
      <svg viewBox="0 0 246 246" aria-hidden="true" ref={ring}>
        <linearGradient id={gradient} x2="1" y2="1">
          <stop stopColor="var(--sky)" />
          <stop offset=".5" stopColor="var(--blue)" />
          <stop offset="1" stopColor="var(--gold)" />
        </linearGradient>
        <g fill="none" stroke={`url(#${gradient})`} strokeWidth="1.5" opacity=".8">
          {Array.from({ length: 27 }, (_, index) => {
            const angle = (index / 26) * Math.PI * 2;
            return (
              <ellipse
                key={angle}
                cx={123 + 10 * Math.sin(angle)}
                cy={123 + 10 * Math.cos(angle)}
                rx="94"
                ry="75"
                opacity=".54"
                transform={`rotate(${index * 7} 123 123)`}
              />
            );
          })}
        </g>
      </svg>
      {children}
    </div>
  );
}
