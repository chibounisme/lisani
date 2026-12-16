import "../styles/signal-bars.css";

const full = Array.from({ length: 49 }, (_, i) => i - 24);
export function SignalBars({ levels }: { levels: number[] }) {
  return (
    <div className="signal-bars" dir="ltr" aria-hidden="true">
      {full.map((offset) => {
        const i = Math.abs(offset);
        return <span key={offset} style={{ height: 3 + (levels[i] ?? 0) * 27 }} />;
      })}
    </div>
  );
}
