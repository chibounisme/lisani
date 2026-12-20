import { useEffect, useEffectEvent, useState } from "react";
import type { Meter } from "../desktop";
import { recording } from "../i18n/Recording";
import { useI18n } from "../i18n/useI18n";
import { SignalBars } from "./SignalBars";
import { type End, type Turn, turnLimit } from "./turn";
import { useMeter } from "./useMeter";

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

export function LiveInput({ turn, onEnd }: { turn: Turn; onEnd: (reason: End) => void }) {
  const { language, format } = useI18n();
  const copy = recording[language];
  const [until] = useState(() => performance.now() + turnLimit);
  const [remaining, setRemaining] = useState(turnLimit / 1000);
  const expire = useEffectEvent(() => onEnd("limit"));
  useEffect(() => {
    const timer = setTimeout(() => expire(), until - performance.now());
    return () => clearTimeout(timer);
  }, [until]);
  const meter = useMeter(
    () => onEnd("interrupt"),
    () => {
      const now = performance.now();
      if (now >= until) return onEnd("limit");
      setRemaining(Math.ceil((until - now) / 1000));
    },
  );
  return (
    <div className="live-input">
      <div className="signal-row">
        <span role="timer" aria-label={copy.timeLeft} title={copy.timeLeft}>
          <bdi dir="ltr">{format.duration(remaining * 1000)}</bdi>
        </span>
        {meter && <Signal meter={meter} />}
      </div>
      {meter?.clipping && (
        <p role="status" className="level-warning">
          {copy.loud}
        </p>
      )}
      {turn.camera && (
        <p role="status">{language === "ar" ? "الكاميرا قيد التسجيل" : "Camera recording"}</p>
      )}
    </div>
  );
}
