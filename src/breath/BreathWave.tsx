import { useLayoutEffect, useRef } from "react";
import { guidedSeconds, type useGuide } from "./useGuide";

function strands(id: string, count: number, curve: (t: number) => string) {
  return (
    <svg viewBox="0 0 1000 240" preserveAspectRatio="none" fill="none" aria-hidden="true">
      <linearGradient id={id} gradientUnits="userSpaceOnUse" x2="1000">
        <stop stopColor="var(--water)" stopOpacity="0" />
        <stop offset=".14" stopColor="var(--water)" />
        <stop offset=".32" stopColor="var(--swell)" />
        <stop offset=".5" stopColor="currentColor" />
        <stop offset=".68" stopColor="var(--glint)" />
        <stop offset=".86" stopColor="var(--sun)" />
        <stop offset="1" stopColor="var(--sun)" stopOpacity="0" />
      </linearGradient>
      <g stroke={`url(#${id})`}>
        {Array.from({ length: count }, (_, i) => {
          const t = i / (count - 1);
          return (
            <path
              key={t}
              d={curve(t)}
              strokeWidth={i === 0 ? 1.65 : 0.95}
              strokeOpacity={i === 0 ? 1 : 0.43 - 0.32 * t}
              vectorEffect="non-scaling-stroke"
            />
          );
        })}
      </g>
    </svg>
  );
}

// The first strand peaks at (500, 36). Scaling around that point keeps it on the marker.
const crest = strands(
  "breath-crest",
  17,
  (t) => `M0 ${108 - 40 * t}
    C90 ${86 + 158 * t} 142 ${190 + 10 * t} 240 ${190 - 71 * t}
    C338 ${190 - 152 * t} 392 ${36 + 112 * t} 500 ${36 + 132 * t}
    C608 ${36 + 152 * t} 662 ${190 + 44 * t} 760 ${190 - 46 * t}
    C858 ${190 - 136 * t} 910 ${86 - 36 * t} 1000 ${108 + 96 * t}`,
);
const wake = strands(
  "breath-wake",
  13,
  (t) => `M0 ${144 + 65 * t}
    C138 ${228 - 171 * t} 196 ${8 + 12 * t} 365 ${127 + 53 * t}
    S594 ${226 - 182 * t} 735 ${117 + 35 * t}
    S882 ${79 + 190 * t} 1000 ${152 - 80 * t}`,
);

const layers = [
  [".breath-lift", "translateY(46%)", "translateY(0%)"],
  [".breath-spread", "scale(.91, .4)", "scale(1, 1)"],
  [".breath-wake", "translateY(13%) scale(.9, .61)", "translateY(-3%) scale(1, 1)"],
] as const;

const sunlight = [
  { color: "var(--crest)" },
  { color: "var(--inhale)", offset: 0.13 },
  { color: "var(--inhale)", offset: 0.42 },
  { color: "var(--peak)", offset: 0.5 },
  { color: "var(--exhale)", offset: 0.58 },
  { color: "var(--exhale)", offset: 0.87 },
  { color: "var(--crest)" },
];

// Let the wake drift sideways through each change in direction.
const drift = [
  { transform: "translateX(0%)", easing: "ease-out" },
  { transform: "translateX(5%)", offset: 0.25, easing: "ease-in-out" },
  { transform: "translateX(-5%)", offset: 0.75, easing: "ease-in" },
  { transform: "translateX(0%)" },
];

const settle = 1_100;
type Props = { guide?: ReturnType<typeof useGuide>["guide"] };

export function BreathWave({ guide }: Props) {
  const wave = useRef<HTMLDivElement>(null);
  const start = guide?.start;
  const pausedAt = guide?.paused ? guide.now : undefined;
  const beat = guide && guide.pace * 1_000;
  const end = guide && guidedSeconds(guide) * 1_000;
  const phase = guide?.phase;
  const repeating = phase === "in" || phase === "out";

  useLayoutEffect(() => {
    const surface = wave.current;
    if (!surface || start === undefined || !beat || !end) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce), (forced-colors: active)");
    const animations: Animation[] = [];
    function stop() {
      for (const animation of animations) animation.cancel();
      animations.length = 0;
    }
    const sync = () => {
      stop();
      if (still.matches || document.hidden) return;
      const origin = repeating ? start : start + end;
      const offset = (pausedAt ?? performance.now()) - origin;
      if (!repeating && offset >= settle) return;

      for (const [selector, low, high] of layers) {
        const layer = surface.querySelector(selector);
        if (!layer) continue;
        // Settle from the bottom of the last complete breath into the resting curve.
        const frames = repeating
          ? [{ transform: low }, { transform: high }]
          : [{}, { transform: low }];
        animations.push(
          layer.animate(frames, {
            duration: repeating ? beat : settle,
            easing: "cubic-bezier(.37, 0, .63, 1)",
            direction: repeating ? "alternate" : "reverse",
            iterations: repeating ? Infinity : 1,
          }),
        );
      }
      if (repeating) {
        // Open the strands once on the first inhale, on the same clock as their rise.
        if (offset < 800) {
          animations.push(
            surface.animate(
              [
                { opacity: 0, scale: ".45 .12" },
                { opacity: 1, scale: "1 1" },
              ],
              { duration: 800, easing: "cubic-bezier(.18,.65,.2,1)" },
            ),
          );
        }
        const cycle = { duration: beat * 2, iterations: Infinity };
        animations.push(surface.animate(sunlight, cycle));
        const current = surface.querySelector(".breath-wake svg");
        if (current) animations.push(current.animate(drift, cycle));
      }
      for (const animation of animations) {
        if (pausedAt !== undefined) animation.pause();
        animation.currentTime = offset;
      }
    };
    sync();
    still.addEventListener("change", sync);
    document.addEventListener("visibilitychange", sync);
    return () => {
      stop();
      still.removeEventListener("change", sync);
      document.removeEventListener("visibilitychange", sync);
    };
  }, [start, beat, end, repeating, pausedAt]);

  return (
    <div className="breath-wave" aria-hidden="true" ref={wave}>
      <div className="breath-wake">{wake}</div>
      <div className="breath-lift">
        <div className="breath-spread">{crest}</div>
      </div>
    </div>
  );
}
