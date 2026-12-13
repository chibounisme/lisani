import "../styles/signal-bars.css";

const full = Array.from({ length: 49 }, (_, i) => i - 24);
const small = Array.from({ length: 17 }, (_, i) => i - 8);

export function SignalBars({ levels, compact = false }: { levels: number[]; compact?: boolean }) {
  return (
    <div className="signal-bars" dir="ltr" aria-hidden="true">
      {(compact ? small : full).map((offset) => {
        const i = Math.abs(offset) * (compact ? 3 : 1);
        const level = compact
          ? Math.max(levels[i] ?? 0, levels[i + 1] ?? 0, levels[i + 2] ?? 0)
          : (levels[i] ?? 0);
        return <span key={offset} style={{ height: 3 + level * (compact ? 21 : 27) }} />;
      })}
    </div>
  );
}
