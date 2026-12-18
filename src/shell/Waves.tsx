import { useEffect, useRef } from "react";

// Interpolate the control points once. Each ribbon moves as a single layer.
function ribbon(id: string, curve: (offset: number) => string) {
  return (
    <svg viewBox="0 0 1440 340" preserveAspectRatio="none" fill="none" aria-hidden="true">
      <linearGradient id={id} gradientUnits="userSpaceOnUse" x2="1440">
        <stop offset=".06" stopColor="var(--sky)" />
        <stop offset=".4" stopColor="var(--blue)" />
        <stop offset=".7" stopColor="var(--gold)" />
        <stop offset=".94" stopColor="var(--amber)" />
      </linearGradient>
      <g stroke={`url(#${id})`}>
        {Array.from({ length: 37 }, (_, i) => {
          const offset = i / 18 - 1;
          return (
            <path
              key={offset}
              d={curve(offset)}
              strokeOpacity={0.14 + 0.26 * offset ** 2}
              vectorEffect="non-scaling-stroke"
            />
          );
        })}
      </g>
    </svg>
  );
}

const near = ribbon(
  "near",
  (t) => `M0 ${240 - 38 * t}
    C250 ${-45 + 42 * t} 408 ${200 + 168 * t} 706 ${212 + 28 * t}
    S1080 ${-64 + 16 * t} 1440 ${228 + 90 * t}`,
);
const far = ribbon(
  "far",
  (t) => `M0 ${195 + 88 * t}
    C314 ${98 + 176 * t} 405 ${320 - 66 * t} 740 ${235 - 52 * t}
    S1190 ${64 - 174 * t} 1440 ${190 + 30 * t}`,
);

export function Waves({ still }: { still: boolean }) {
  const backdrop = useRef<HTMLDivElement>(null);
  useEffect(() => {
    function visibility() {
      backdrop.current?.toggleAttribute("hidden", document.hidden);
    }
    visibility();
    document.addEventListener("visibilitychange", visibility);
    return () => document.removeEventListener("visibilitychange", visibility);
  }, []);
  return (
    <div className="waves" data-still={still || undefined} ref={backdrop} aria-hidden="true">
      {far}
      {near}
    </div>
  );
}
