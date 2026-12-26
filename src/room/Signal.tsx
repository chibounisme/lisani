import type { Meter } from "../desktop";
import { recording } from "../i18n/Recording";
import { useI18n } from "../i18n/useI18n";

export function Signal({ meter, speaking }: { meter?: Meter; speaking: boolean }) {
  const { language } = useI18n();
  if (!meter) return <SignalBars speaking={speaking} />;
  const level = Math.round(Math.min(1, Math.max(0, meter.level)) * 100);
  return (
    <div className="signal" data-clipping={meter.clipping}>
      <SignalBars levels={meter.levels} />
      <meter aria-label={recording[language].level} min={0} max={100} value={level} />
    </div>
  );
}

const full = Array.from({ length: 49 }, (_, i) => i - 24);

function SignalBars({ levels, speaking }: { levels?: number[]; speaking?: boolean }) {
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
