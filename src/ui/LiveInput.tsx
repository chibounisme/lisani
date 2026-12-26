import type { Meter } from "../desktop";
import { recording } from "../i18n/Recording";
import { useI18n } from "../i18n/useI18n";
import { SignalBars } from "./SignalBars";

export function Signal({ meter }: { meter: Meter }) {
  const { language } = useI18n();
  const level = Math.round(Math.min(1, Math.max(0, meter.level)) * 100);
  return (
    <div className="signal" data-speaking={meter.speech} data-clipping={meter.clipping}>
      <div className="trace">
        <SignalBars levels={meter.levels} />
        <meter aria-label={recording[language].level} min={0} max={100} value={level} />
      </div>
    </div>
  );
}
