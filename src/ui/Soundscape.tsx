// Contours fade from the reading column into a sound wave on the right.
const coast = Array.from({ length: 54 }, (_, i) => {
  const t = i / 53;
  const points = [
    [0, 202 + t * 30],
    [130, 183 + t * 90],
    [173, 246 + t * 98],
    [270, 148 + t * 140],
    [343, 76 + t * 202],
    [368, 158 + t * 146],
    [428, 105 + t * 158],
    [495, 46 + t * 195],
    [531, 64 + t * 217],
    [610, 12 + t * 151],
  ];
  const n = (v: number[]) => v.map((x) => x.toFixed(1)).join(" ");
  return {
    d: `M${n(points[0] ?? [])} C${points.slice(1).map(n).join(" ")}`,
    opacity: 0.26 + t * 0.55,
  };
});
const tide = Array.from({ length: 36 }, (_, i) => {
  const t = i / 35;
  return `M0 234 C140 ${234 + t * 40} 247 ${140 + 91 * t} 330 ${163 + 120 * t} S517 ${261 - 68 * t} 610 ${119 + 145 * t}`;
});

export function Soundscape() {
  return (
    <svg
      className="landscape"
      viewBox="0 0 588 253"
      preserveAspectRatio="xMaxYMax slice"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="sun" x1="0" y1="0" x2="0" y2="1">
          <stop stopColor="var(--sun)" />
          <stop offset="1" stopColor="var(--light)" />
        </linearGradient>
        <linearGradient id="water">
          <stop stopColor="var(--coast)" stopOpacity="0" />
          <stop offset=".6" stopColor="var(--coast)" />
        </linearGradient>
      </defs>
      <circle cx="387" cy="87" r="44" fill="url(#sun)" />
      <g fill="none" stroke="url(#water)" strokeWidth="1.1">
        {coast.map((line) => (
          <path key={line.d} d={line.d} opacity={line.opacity} />
        ))}
      </g>
      <g fill="none" stroke="var(--tide)" strokeWidth="1.1" opacity=".65">
        {tide.map((d) => (
          <path key={d} d={d} />
        ))}
      </g>
    </svg>
  );
}
