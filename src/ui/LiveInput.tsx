import { ArrowDown, Captions, CaptionsOff } from "lucide-react";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import type { Caption, Meter } from "../desktop";
import { format } from "../i18n/format";
import { useEnglishInstallation } from "../settings/englishDownload";
import { keyboardScroll } from "./keyboardScroll";
import { SignalBars } from "./SignalBars";
import { type End, type Pause, type Turn, turnLimit } from "./turn";
import { useMeter } from "./useMeter";
import { usePreview } from "./usePreview";

function LiveWords({
  recordingId,
  follow,
}: {
  recordingId: number;
  follow?: (text: string | null) => void;
}) {
  const [words, setWords] = useState<Caption>();
  const [error, report] = useState("");
  const line = useRef<HTMLParagraphElement>(null);
  const [reading, setReading] = useState(false);
  usePreview(
    recordingId,
    (caption) => {
      if (follow) follow(caption.text);
      else setWords(caption);
    },
    (message) => {
      follow?.(null);
      report(message);
    },
  );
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
  if (follow) return null;
  if (!words?.text) return <p className="hint">Your words will appear here as you speak.</p>;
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
      <span>
        {meter.clipping
          ? "Input too loud · Move back a little"
          : meter.speech
            ? "Speech detected"
            : "Listening"}
      </span>
    </div>
  );
}

function pauseHint(turn: Turn, countdown?: number | "manual") {
  if (countdown === "manual")
    return turn.reviewWords
      ? "Choose Done speaking to review your words."
      : "Choose Done speaking to send.";
  if (countdown === undefined)
    return `${turn.reviewWords ? "Review your words" : "Sends"} after a ${format.count(turn.patience)} s pause`;
  return `${turn.reviewWords ? "Review your words" : "Sending"} in ${format.count(countdown)} s`;
}

export function LiveInput({
  english,
  turn,
  pause,
  onEnd,
  focusDone,
  follow,
}: {
  english: boolean;
  turn?: Turn;
  pause: Pause;
  onEnd: (reason: End) => void;
  focusDone: () => void;
  follow?: (text: string | null) => void;
}) {
  const installation = useEnglishInstallation();
  const [until] = useState(() => performance.now() + turnLimit);
  const [remaining, setRemaining] = useState(turnLimit / 1000);
  const [countdown, setCountdown] = useState<number | "manual">();
  const mode = turn?.mode;
  const expire = useEffectEvent(() => onEnd("limit"));
  useEffect(() => {
    if (!mode) return;
    const timer = setTimeout(() => expire(), until - performance.now());
    return () => clearTimeout(timer);
  }, [until, mode]);
  const meter = useMeter(
    () => onEnd(turn ? "interrupt" : "finish"),
    (frame) => {
      if (!turn) return;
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
  return (
    <div className="live-input">
      {meter && <Signal meter={meter} />}
      {turn && (
        <div className="hint">
          <span role="timer">
            <bdi>{format.duration(remaining * 1000)}</bdi> left
          </span>
          {turn.mode === "natural" && meter && (
            <>
              {" · "}
              <span role="status">{pauseHint(turn, countdown)}</span>{" "}
              {countdown !== "manual" && (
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
              )}
            </>
          )}
        </div>
      )}
      {english &&
        meter &&
        (follow ? (
          <LiveWords key={installation} recordingId={meter.recordingId} follow={follow} />
        ) : (
          <div className="captions">
            {visible && <LiveWords key={installation} recordingId={meter.recordingId} />}
            <button
              className="icon"
              type="button"
              title={visible ? "Hide live transcript" : "Show live transcript"}
              aria-label={visible ? "Hide live transcript" : "Show live transcript"}
              onClick={() => show(!visible)}
            >
              {visible ? <Captions /> : <CaptionsOff />}
            </button>
          </div>
        ))}
    </div>
  );
}
