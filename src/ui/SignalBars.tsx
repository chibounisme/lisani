const full = Array.from({ length: 49 }, (_, i) => i - 24);

export function SignalBars({ levels, speaking }: { levels?: number[]; speaking?: boolean }) {
  return (
    <div className="signal-bars" dir="ltr" aria-hidden="true">
      {full.map((offset) => {
        const i = Math.abs(offset);
        // Speech activity is decorative. Only real input levels feed the meter.
        const level = speaking
          ? (1 - i / 25) * (0.25 + 0.6 * Math.abs(Math.sin(i * 2)))
          : levels?.[i];
        return (
          <span
            key={offset}
            style={{
              height: 3 + (level ?? 0) * 92,
              backgroundPosition: `${((offset + 24) / 48) * 100}% 0`,
            }}
          />
        );
      })}
    </div>
  );
}
