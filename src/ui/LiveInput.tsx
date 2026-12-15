import { ArrowDown, Captions, CaptionsOff } from "lucide-react";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import type { Caption, Meter } from "../desktop";
import { format } from "../i18n/format";
import { refreshEnglishModel, useEnglishDownload } from "../settings/englishDownload";
import { keyboardScroll } from "./keyboardScroll";
import { SignalBars } from "./SignalBars";
import { type End, type Pause, type Turn, turnLimit } from "./turn";
import { useMeter } from "./useMeter";
import { usePreview } from "./usePreview";

function LiveWords({ recordingId }: { recordingId: number }) {
  const [words, setWords] = useState<Caption>();
  const [error, report] = useState("");
  const line = useRef<HTMLParagraphElement>(null);
  const [reading, setReading] = useState(false);
  usePreview(recordingId, setWords, (message) => {
    void refreshEnglishModel().then((status) => {
      if (status !== "missing") report(message);
    });
  });
  useEffect(() => {
    const log = line.current;
    if (!words?.text || !log) return;
    if (!reading) log.scrollTop = log.scrollHeight;
    return keyboardScroll(log);
  }, [words?.text, reading]);

  if (error)
    return (
      <p role="status" className="hint">
        {error}
      </p>
    );
  if (!words?.text) return null;
  return (
    <>
      <p
        className="live-words"
        role="log"
        ref={line}
        aria-label="Live transcript"
        aria-live="off"
        onScroll={({ currentTarget: el }) =>
          setReading(el.scrollHeight - el.clientHeight - el.scrollTop > 3)
        }
        dir="auto"
      >
        {words.stable}
        <span role="note" aria-label="Draft words" title="Draft words">
          {words.text.slice(words.stable.length)}
        </span>
      </p>
      {reading && (
        <button
          type="button"
          className="icon latest"
          aria-label="Jump to latest words"
          title="Jump to latest words"
          onClick={() => setReading(false)}
        >
          <ArrowDown />
        </button>
      )}
    </>
  );
}

function Signal({ meter }: { meter: Meter }) {
  const level = Math.round(Math.min(1, Math.max(0, meter.level)) * 100);
  return (
    <div className="signal" data-speaking={meter.speech} data-clipping={meter.clipping}>
      <div className="trace">
        <SignalBars levels={meter.levels} />
        <meter aria-label="Microphone level" min={0} max={100} value={level} />
      </div>
    </div>
  );
}

export function LiveInput({
  english,
  turn,
  pause,
  onEnd,
  focusDone,
}: {
  english: boolean;
  turn: Turn;
  pause: Pause;
  onEnd: (reason: End) => void;
  focusDone: () => void;
}) {
  const { installation, status } = useEnglishDownload();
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
  const [visible, show] = useState(true);
  const captions = english && status !== "missing" && !!meter;
  const title = visible ? "Hide live transcript" : "Show live transcript";
  return (
    <div className="live-input">
      <div className="signal-row">
        <span role="timer" aria-label="Time left" title="Time left">
          <bdi>{format.duration(remaining * 1000)}</bdi>
        </span>
        {meter && <Signal meter={meter} />}
        {captions && (
          <button
            className="icon"
            type="button"
            title={title}
            aria-label={title}
            onClick={() => show(!visible)}
          >
            {visible ? <Captions /> : <CaptionsOff />}
          </button>
        )}
      </div>
      {meter?.clipping && (
        <p role="status" className="level-warning">
          Input too loud. Move back a little.
        </p>
      )}
      {turn.mode === "natural" && typeof countdown === "number" && (
        <div className="pause-notice">
          <span role="status">
            {turn.reviewWords ? "Review in" : "Sending in"} {format.count(countdown)} s
          </span>
          <button
            type="button"
            className="quiet"
            onClick={() => {
              setCountdown(pause.keepTalking());
              focusDone();
            }}
          >
            Keep talking
          </button>
        </div>
      )}
      {captions && visible && (
        <div className="captions">
          <LiveWords key={`${installation}-${meter.recordingId}`} recordingId={meter.recordingId} />
        </div>
      )}
    </div>
  );
}
