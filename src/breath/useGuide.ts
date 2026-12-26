import { useLayoutEffect, useState } from "react";

export const counts = [3, 4, 5] as const;
export type Rhythm = { pace: (typeof counts)[number]; minutes: 1 | 5 };
type Clock = Rhythm & { start: number; now: number; paused: boolean };
export const countdown = 4_000;

export function guidedSeconds({ minutes, pace }: Rhythm) {
  const seconds = minutes * 60;
  return seconds - (seconds % (2 * pace));
}

function cue({ minutes, pace }: Rhythm, elapsed: number) {
  const length = minutes * 60;
  const remaining = Math.max(0, length - Math.max(0, elapsed));
  const cycle = 2 * pace;
  if (elapsed < 0) return { phase: "ready", seconds: -elapsed, remaining } as const;
  if (!remaining) return { phase: "finished", seconds: 0, remaining } as const;
  // Leave the last few seconds unguided if a whole breath won't fit.
  if (elapsed >= guidedSeconds({ minutes, pace }))
    return { phase: "free", seconds: 0, remaining } as const;
  return {
    phase: elapsed % cycle < pace ? "in" : "out",
    seconds: pace - (elapsed % pace),
    remaining,
  } as const;
}

function begin(rhythm: Rhythm): Clock {
  const now = performance.now();
  return { ...rhythm, now, start: now + countdown, paused: false };
}
export function useGuide(initial: Rhythm) {
  const [clock, setClock] = useState<Clock>(() => begin(initial));
  const elapsed = Math.floor((clock.now - clock.start) / 1_000);
  const guide = { ...clock, ...cue(clock, elapsed) };

  useLayoutEffect(() => {
    if (clock.paused || !guide.remaining) return;
    const tick = () => {
      const now = performance.now();
      setClock((prev) => (prev === clock ? { ...clock, now } : prev));
    };
    // An obscured window still crosses the start and end of the session.
    // Skip intermediate ticks until it becomes visible again.
    const boundary = elapsed < 0 ? 0 : clock.minutes * 60;
    const next = clock.start + (document.hidden ? boundary : elapsed + 1) * 1_000;
    const timer = window.setTimeout(tick, Math.ceil(next - performance.now()));
    document.addEventListener("visibilitychange", tick);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [clock, elapsed, guide.remaining]);

  function start(rhythm: Rhythm) {
    setClock(begin(rhythm));
  }

  function toggle() {
    if (!guide.remaining) return;
    const now = performance.now();
    setClock({
      ...clock,
      now,
      paused: !clock.paused,
      start: clock.paused ? clock.start + (now - clock.now) : clock.start,
    });
  }

  return { start, toggle, guide };
}
