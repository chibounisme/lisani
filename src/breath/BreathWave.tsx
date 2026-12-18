import { useLayoutEffect, useRef } from "react";
import "../styles/breath-wave.css";

// The brightest strand passes through the marker at (500, 30).
function strands(id: string, curve: (t: number) => string) {
  return (
    <svg viewBox="0 0 1000 240" preserveAspectRatio="none" fill="none" aria-hidden="true">
      <linearGradient id={id} gradientUnits="userSpaceOnUse" x2="1000">
        <stop stopColor="var(--water)" stopOpacity="0" />
        <stop offset=".16" stopColor="var(--water)" />
        <stop offset=".4" stopColor="var(--swell)" />
        <stop offset=".5" stopColor="var(--crest)" />
        <stop offset=".65" stopColor="var(--swell)" />
        <stop offset=".84" stopColor="var(--sun)" />
        <stop offset="1" stopColor="var(--sun)" stopOpacity="0" />
      </linearGradient>
      <g stroke={`url(#${id})`}>
        {Array.from({ length: 21 }, (_, i) => {
          const t = i / 20;
          return (
            <path
              key={t}
              d={curve(t)}
              strokeWidth={t === 0 ? 1.6 : 1}
              strokeOpacity={t === 0 ? 0.92 : 0.4 - 0.28 * t}
              vectorEffect="non-scaling-stroke"
            />
          );
        })}
      </g>
    </svg>
  );
}

const crest = strands(
  "breath-crest",
  (t) => `M0 ${106 - 48 * t}
    C100 ${91 + 154 * t} 143 ${195 + 16 * t} 240 ${195 - 64 * t}
    C338 ${195 - 144 * t} 391 ${30 + 132 * t} 500 ${30 + 132 * t}
    C609 ${30 + 132 * t} 662 ${195 + 40 * t} 760 ${195 - 44 * t}
    C857 ${195 - 128 * t} 900 ${91 - 44 * t} 1000 ${106 + 98 * t}`,
);
const wake = strands(
  "breath-wake",
  (t) => `M0 ${140 + 72 * t}
    C171 ${242 - 188 * t} 204 ${24 + 8 * t} 373 ${134 + 50 * t}
    S605 ${216 - 175 * t} 735 ${116 + 40 * t}
    S875 ${96 + 180 * t} 1000 ${148 - 68 * t}`,
);

type Props = { pace?: number; start?: number; pausedAt?: number };

export function BreathWave({ pace, start, pausedAt }: Props) {
  const wave = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const surface = wave.current;
    if (!surface || start === undefined || !pace) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce), (forced-colors: active)");
    const layers = surface.querySelectorAll(".breath-lift, .breath-spread, .breath-wake");
    const animations: Animation[] = [];
    function stop() {
      for (const animation of animations) animation.cancel();
      animations.length = 0;
    }
    const sync = () => {
      stop();
      if (still.matches || document.hidden) return;
      const offset = (pausedAt ?? performance.now()) - start;
      for (const layer of layers) {
        const animation = layer.animate([{}, { transform: "none" }], {
          duration: pace * 1_000,
          easing: "ease-in-out",
          direction: "alternate",
          iterations: Infinity,
        });
        if (pausedAt !== undefined) animation.pause();
        animation.currentTime = offset;
        animations.push(animation);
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
  }, [start, pace, pausedAt]);

  return (
    <div className="breath-wave" aria-hidden="true" ref={wave}>
      <div className="breath-wake">{wake}</div>
      <div className="breath-lift">
        <div className="breath-spread">{crest}</div>
      </div>
    </div>
  );
}
