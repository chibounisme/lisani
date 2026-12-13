import { ArrowDown, Captions, CaptionsOff } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { Caption, Meter } from "../desktop";
import { useEnglishInstallation } from "../settings/englishDownload";
import { keyboardScroll } from "./keyboardScroll";
import { SignalBars } from "./SignalBars";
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

export function LiveInput({
  english,
  onInterrupted,
  follow,
}: {
  english: boolean;
  onInterrupted: () => void;
  follow?: (text: string | null) => void;
}) {
  const installation = useEnglishInstallation();
  const meter = useMeter(onInterrupted);
  const [visible, show] = useState(true);
  return (
    <div className="live-input">
      {meter && <Signal meter={meter} />}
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
