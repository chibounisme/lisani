const reflections = Array.from({ length: 18 }, (_, i) => {
  const y = 154 + i * 3;
  const reach = 8 + 9 * Math.cos(i * 5) + (18 - i);
  const center = 400 + Math.sin(i * 7) * 11;
  return { y, start: center - reach, end: center + reach };
});

const waves = Array.from({ length: 19 }, (_, i) => {
  const y = 161 + i * 4;
  return `M0 ${y} C180 ${y - 26 + i} 311 ${y + 17} 415 ${y + 2} S640 ${y - 22} 800 ${y}`;
});

export function Cove({ movement }: { movement: string }) {
  return (
    <svg
      className="breath-cove"
      viewBox="0 0 800 244"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
      data-movement={movement}
    >
      <defs>
        <linearGradient id="cove-sky" x2="0" y2="1">
          <stop stopColor="#113c36" />
          <stop offset=".62" stopColor="#44796f" />
          <stop offset="1" stopColor="#99bba0" />
        </linearGradient>
        <radialGradient id="cove-glow">
          <stop stopColor="#ffe4ad" stopOpacity=".68" />
          <stop offset="1" stopColor="#f6cf86" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="cove-sun" x2="0" y2="1">
          <stop stopColor="#fff2cb" />
          <stop offset="1" stopColor="#ffb578" />
        </linearGradient>
        <linearGradient id="cove-water" x2="0" y2="1">
          <stop stopColor="#689985" />
          <stop offset="1" stopColor="#113c36" />
        </linearGradient>
        <linearGradient id="cove-fade" x2="0" y2="1">
          <stop stopColor="#113c36" stopOpacity="0" />
          <stop offset="1" stopColor="#113c36" />
        </linearGradient>
      </defs>
      <path fill="url(#cove-sky)" d="M0 0H800V154H0Z" />
      <g className="breath-light">
        <ellipse cx="400" cy="110" rx="199" ry="107" fill="url(#cove-glow)" />
        <circle cx="400" cy="101" r="40" fill="url(#cove-sun)" />
        <g fill="none" stroke="#ffedc6" strokeWidth=".7">
          <circle cx="400" cy="101" r="55" opacity=".28" />
          <circle cx="400" cy="101" r="69" opacity=".18" />
          <circle cx="400" cy="101" r="83" opacity=".1" />
        </g>
      </g>
      <path fill="#57867b" d="M0 135Q176 86 270 117T395 150H0Z" />
      <path fill="#426f68" d="M417 155Q466 153 531 117T707 91L800 154Z" />
      <path fill="#2d645b" d="M0 78Q60 70 135 110T310 154H0Z" />
      <path fill="#25574e" d="M481 155Q565 117 615 117T733 78L800 51V155Z" />
      <path fill="url(#cove-water)" d="M0 152H800V244H0Z" />
      <g stroke="#fff0c5" strokeLinecap="round" fill="none">
        {reflections.map(({ y, start, end }, i) => (
          <path key={y} d={`M${start} ${y} H${end}`} opacity={0.9 - i * 0.05} strokeWidth="1.3" />
        ))}
      </g>
      <g stroke="#c5e7cf" strokeWidth=".6" opacity=".47" fill="none">
        {waves.map((d) => (
          <path key={d} d={d} />
        ))}
      </g>
      <path fill="#164b42" d="M0 109Q56 104 124 135T272 164Q60 169 0 206Z" />
      <path fill="#164b42" d="M800 104Q754 89 682 134T529 171Q717 180 800 204Z" />
      <path fill="#113c36" d="M0 142Q68 153 129 181T304 234L0 244ZM800 143Q674 210 484 244H800Z" />
      <path fill="url(#cove-fade)" d="M0 181H800V244H0Z" />
    </svg>
  );
}
