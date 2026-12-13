import { useLayoutEffect, useRef } from "react";
import "../styles/rosette.css";

const turns = Array.from({ length: 8 }, (_, i) => i * 45);

function Illumination() {
  return (
    <defs>
      <linearGradient id="rosette-gold" x1="0" y1="1" x2=".8" y2="0">
        <stop stopColor="#b68137" />
        <stop offset=".27" stopColor="var(--honey)" />
        <stop offset=".47" stopColor="#fff1bf" />
        <stop offset=".8" stopColor="#cb9446" />
        <stop offset="1" stopColor="#f8cd7b" />
      </linearGradient>
      <linearGradient id="rosette-pigment" x1="0" y1="1" x2=".2" y2="0">
        <stop stopColor="#485eac" />
        <stop offset=".56" stopColor="var(--indigo)" />
        <stop offset="1" stopColor="#344989" />
      </linearGradient>
      <linearGradient id="rosette-inlay" x2=".6" y2="1">
        <stop stopColor="#667ece" />
        <stop offset=".52" stopColor="#354c95" />
        <stop offset="1" stopColor="var(--indigo)" />
      </linearGradient>
      <radialGradient id="rosette-glow">
        <stop stopColor="#fffdf0" />
        <stop offset=".17" stopColor="#fff1b7" />
        <stop offset=".42" stopColor="var(--honey)" stopOpacity=".8" />
        <stop offset=".72" stopColor="#e89d50" stopOpacity=".25" />
        <stop offset="1" stopColor="#edb35d" stopOpacity="0" />
      </radialGradient>
      <linearGradient id="rosette-rule" gradientUnits="userSpaceOnUse" x1="120" x2="340">
        <stop stopColor="var(--gold)" stopOpacity=".6" />
        <stop offset="1" stopColor="var(--gold)" stopOpacity="0" />
      </linearGradient>
      <g id="rosette-flourish" fill="var(--gold)">
        <path d="M121 0H340" stroke="url(#rosette-rule)" />
        <path d="M132 0l8 -3 8 3 -8 3Z" />
        <circle cx="155" r="1.6" />
      </g>
      <g id="rosette-sepal">
        <path
          d="M0 -6 -12 -56 0 -80 12 -56Z"
          fill="url(#rosette-inlay)"
          stroke="url(#rosette-gold)"
          strokeWidth="1.5"
        />
        <path d="M0 -72 -3 -61 0 -55 3 -61Z" fill="url(#rosette-gold)" />
      </g>
      <g id="rosette-petal">
        <path
          d="M0 -12 -15.5 -37.5C-24 -58 -7 -74 0 -98C7 -74 24 -58 15.5 -37.5Z"
          fill="url(#rosette-pigment)"
          stroke="url(#rosette-gold)"
          strokeWidth="1.4"
          vectorEffect="non-scaling-stroke"
        />
        <path
          d="M0 -24 -10 -41C-16 -55 -5 -67 0 -81C5 -67 16 -55 10 -41Z"
          fill="url(#rosette-inlay)"
          stroke="url(#rosette-gold)"
        />
        <path d="M0 -69 -3 -54 0 -48 3 -54Z" fill="url(#rosette-gold)" />
        <circle cy="-42" r="1.6" fill="var(--honey)" />
      </g>
      <path
        id="rosette-star"
        d="M0 -28 8.2 -19.8H19.8V-8.2L28 0 19.8 8.2V19.8H8.2L0 28 -8.2 19.8H-19.8V8.2L-28 0 -19.8 -8.2V-19.8H-8.2Z"
      />
    </defs>
  );
}

export function Rosette({ started, pace }: { started: number | null; pace: number }) {
  const light = useRef<SVGGElement>(null);
  useLayoutEffect(() => {
    const flower = light.current;
    if (!flower || started === null) return;
    const motion = window.matchMedia("(prefers-reduced-motion: no-preference)");
    let pulse: Animation | undefined;
    const sync = () => {
      pulse?.cancel();
      if (!motion.matches || document.hidden) return;
      pulse = flower.animate([{ transform: "scale(.72)" }, { transform: "scale(1)" }], {
        duration: pace * 1_000,
        easing: "ease-in-out",
        direction: "alternate",
        iterations: Infinity,
      });
      pulse.currentTime = Math.max(0, performance.now() - started);
    };
    sync();
    motion.addEventListener("change", sync);
    document.addEventListener("visibilitychange", sync);
    return () => {
      pulse?.cancel();
      motion.removeEventListener("change", sync);
      document.removeEventListener("visibilitychange", sync);
    };
  }, [started, pace]);

  return (
    <svg className="breath-rosette" viewBox="0 0 800 244" aria-hidden="true" strokeLinejoin="round">
      <Illumination />
      <g transform="translate(400 122)" fill="var(--gold)">
        <use href="#rosette-flourish" />
        <use href="#rosette-flourish" transform="scale(-1 1)" />
        <circle r="109" fill="none" stroke="var(--gold)" strokeOpacity=".38" />
        {turns.map((turn) => (
          <g key={turn} transform={`rotate(${turn})`}>
            <path d="M0 -114 3 -109 0 -104 -3 -109Z" />
            <circle transform="rotate(22.5)" cy="-109" r="1.5" />
          </g>
        ))}
      </g>
      <g className="breath-light" ref={light}>
        <g transform="translate(400 122)">
          {turns.map((turn) => (
            <use key={turn} href="#rosette-sepal" transform={`rotate(${turn + 22.5})`} />
          ))}
          {turns.map((turn) => (
            <use key={turn} href="#rosette-petal" transform={`rotate(${turn})`} />
          ))}
        </g>
      </g>
      <g transform="translate(400 122)">
        <use
          href="#rosette-star"
          fill="var(--indigo)"
          stroke="url(#rosette-gold)"
          strokeWidth="1.5"
        />
        <use href="#rosette-star" transform="scale(.8)" fill="none" stroke="var(--honey)" />
        <circle r="35" fill="url(#rosette-glow)" />
        <use href="#rosette-star" transform="scale(.4)" fill="#fffbdf" />
      </g>
    </svg>
  );
}
