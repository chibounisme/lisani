import { useLayoutEffect, useState } from "react";

export const counts = [3, 4, 5] as const;
type Pace = (typeof counts)[number];
type Phase = "finished" | "paused" | "rest" | "ready" | "free" | "in" | "out";
const settle = 4;

function begin(minutes: 1 | 5, pace: Pace = 4, rest = false) {
  const now = performance.now();
  return { minutes, origin: now, now, paused: false, rest, pace, firstBreath: settle };
}

function stage(time: ReturnType<typeof begin>, elapsed: number, remaining: number): Phase {
  if (!remaining) return "finished";
  if (time.paused) return "paused";
  if (time.rest) return "rest";
  const cycle = time.pace * 2;
  const guided = elapsed - time.firstBreath;
  if (time.firstBreath + cycle > time.minutes * 60) return "free";
  if (guided < 0) return "ready";
  const position = guided % cycle;
  if (cycle - position > remaining) return "free";
  return position < time.pace ? "in" : "out";
}

export function useGuide() {
  const [clock, setClock] = useState(() => begin(1));
  const { minutes, origin, now, paused, pace, rest, firstBreath } = clock;
  const elapsed = Math.floor((now - origin) / 1_000);
  const remaining = Math.max(0, minutes * 60 - elapsed);
  const phase = stage(clock, elapsed, remaining);
  const moving = phase === "in" || phase === "out";
  const offset = (elapsed - firstBreath) % pace;
  const phaseEnd = moving ? elapsed + pace - offset : firstBreath;

  // Arm the next tick before the new cue becomes visible.
  useLayoutEffect(() => {
    if (!remaining || paused) return;
    const tick = () => {
      const instant = performance.now();
      setClock((current) => (current === clock ? { ...current, now: instant } : current));
    };
    const next = origin + (elapsed + 1) * 1_000;
    const timer = window.setTimeout(tick, Math.ceil(next - performance.now()));
    document.addEventListener("visibilitychange", tick);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [clock, elapsed, remaining, origin, paused]);

  function toggle() {
    const instant = performance.now();
    setClock({
      ...clock,
      paused: !paused,
      now: instant,
      origin: paused ? origin + instant - now : origin,
    });
  }

  return {
    minutes,
    remaining,
    phase,
    beat: moving ? offset + 1 : 0,
    cueUntil: moving || phase === "ready" ? origin + phaseEnd * 1_000 : undefined,
    started: moving ? origin + firstBreath * 1_000 : null,
    rest,
    pace,
    toggle,
    start: (length: 1 | 5) => setClock(begin(length, pace, rest)),
    switchRest: () => setClock({ ...clock, rest: !rest, firstBreath: elapsed + settle }),
    choosePace(value: string) {
      const choice = counts.find((count) => String(count) === value);
      if (choice) setClock({ ...clock, pace: choice, firstBreath: elapsed + settle });
    },
  };
}
