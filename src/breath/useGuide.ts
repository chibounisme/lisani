import { useLayoutEffect, useState } from "react";

export const counts = [3, 4, 5] as const;
export type Rhythm = { pace: (typeof counts)[number]; minutes: 1 | 5 };
type Clock = { start: number; now: number; paused: boolean };
export const countdown = 4_000;

export function guidedSeconds({ minutes, pace }: Rhythm) {
  const seconds = minutes * 60;
  return seconds - (seconds % (2 * pace));
}

export function cue({ pace }: Rhythm, elapsed: number) {
  if (elapsed < 0) return { phase: "ready", seconds: -elapsed } as const;
  return {
    phase: elapsed % (2 * pace) < pace ? "in" : "out",
    seconds: pace - (elapsed % pace),
  } as const;
}

export function useGuide() {
  const [rhythm, setRhythm] = useState<Rhythm>({ minutes: 1, pace: 4 });
  const [clock, setClock] = useState<Clock | null>(null);
  const elapsed = clock ? Math.floor((clock.now - clock.start) / 1_000) : 0;
  const length = guidedSeconds(rhythm);
  const finished = elapsed >= length;
  const guide =
    clock && !finished
      ? {
          ...cue(rhythm, elapsed),
          start: clock.start,
          pausedAt: clock.paused ? clock.now : undefined,
          remaining: length - Math.max(0, elapsed),
        }
      : null;

  useLayoutEffect(() => {
    if (!clock || clock.paused || finished) return;
    const tick = () => {
      const now = performance.now();
      setClock((prev) => (prev === clock ? { ...clock, now } : prev));
    };
    // A covered window only needs to wake for the first inhale and the last exhale.
    const boundary = elapsed < 0 ? 0 : length;
    const next = clock.start + (document.hidden ? boundary : elapsed + 1) * 1_000;
    const timer = window.setTimeout(tick, Math.ceil(next - performance.now()));
    document.addEventListener("visibilitychange", tick);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [clock, elapsed, finished, length]);

  function start() {
    const now = performance.now();
    setClock({ start: now + countdown, now, paused: false });
  }

  function stop() {
    setClock(null);
  }

  function change(next: Rhythm) {
    if (next.pace === rhythm.pace && next.minutes === rhythm.minutes) return;
    setRhythm(next);
    stop();
  }

  function toggle() {
    if (!clock || !guide || guide.phase === "ready") return;
    const now = performance.now();
    setClock({
      now,
      paused: !clock.paused,
      start: clock.paused ? clock.start + (now - clock.now) : clock.start,
    });
  }

  return { rhythm, change, start, stop, toggle, guide, finished };
}

export type Guide = NonNullable<ReturnType<typeof useGuide>["guide"]>;
