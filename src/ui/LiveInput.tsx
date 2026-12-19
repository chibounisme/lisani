import { useEffect, useEffectEvent, useState } from "react";
import type { Meter } from "../desktop";
import { recording } from "../i18n/Recording";
import { useI18n } from "../i18n/useI18n";
import { SignalBars } from "./SignalBars";
import { type End, type Pause, type Turn, turnLimit } from "./turn";
import { useMeter } from "./useMeter";

function Signal({ meter }: { meter: Meter }) {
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

export function LiveInput({
  turn,
  pause,
  onEnd,
  focusDone,
}: {
  turn: Turn;
  pause: Pause;
  onEnd: (reason: End) => void;
  focusDone: () => void;
}) {
  const { language, format } = useI18n();
  const copy = recording[language];
  const [until] = useState(() => performance.now() + turnLimit);
  const [remaining, setRemaining] = useState(turnLimit / 1000);
  const [countdown, setCountdown] = useState<number | "manual">();
  const expire = useEffectEvent(() => onEnd("limit"));
  useEffect(() => {
    const timer = setTimeout(() => expire(), until - performance.now());
    return () => clearTimeout(timer);
  }, [until]);
  const meter = useMeter(
    () => onEnd("interrupt"),
    (frame) => {
      const now = performance.now();
      if (now >= until) return onEnd("limit");
      setRemaining(Math.ceil((until - now) / 1000));
      if (turn.mode !== "natural" || countdown === "manual") return;
      const left = pause.remaining(frame, now, turn.patience);
      if (left === 0) onEnd("pause");
      else setCountdown(left);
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
      {turn.mode === "natural" && typeof countdown === "number" && (
        <div className="pause-notice">
          <span role="status">{copy.sendIn(format.count(countdown))}</span>
          <button
            type="button"
            className="quiet"
            onClick={() => {
              setCountdown(pause.keepTalking());
              focusDone();
            }}
          >
            {copy.keepTalking}
          </button>
        </div>
      )}
      {turn.camera && (
        <p role="status">{language === "ar" ? "الكاميرا قيد التسجيل" : "Camera recording"}</p>
      )}
    </div>
  );
}
