import { ArrowDown, Captions, CaptionsOff } from "lucide-react";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { audio, type Caption, explain, type Meter } from "../desktop";
import { useEnglishInstallation } from "../settings/englishDownload";
import { keyboardScroll } from "./keyboardScroll";

function LiveWords({
  recordingId,
  changed,
  visible,
}: {
  visible: boolean;
  recordingId: number;
  changed: (text: string) => void;
}) {
  const [words, setWords] = useState<Caption>();
  const [error, report] = useState("");
  const line = useRef<HTMLParagraphElement>(null);
  const [reading, setReading] = useState(false);
  const notify = useEffectEvent(changed);
  useEffect(() => {
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    // The recognizer needs half a second of input for its first pass.
    let interval = 540;
    async function listen() {
      const next = performance.now() + interval;
      interval = 420;
      try {
        const result = await audio.preview(recordingId);
        if (!active) return;
        setWords(result);
        notify(result.text);
        timer = setTimeout(listen, Math.max(100, next - performance.now()));
      } catch (e) {
        if (active) report(explain(e));
      }
    }
    void listen();
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [recordingId]);

  useEffect(() => {
    const log = line.current;
    if (!visible || !words?.text || !log) return;
    if (!reading) log.scrollTop = log.scrollHeight;
    return keyboardScroll(log);
  }, [words?.text, reading, visible]);

  if (!visible) return null;
  if (error)
    return (
      <p role="status" className="hint">
        {error}
      </p>
    );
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
  const path = (samples: number[]) =>
    samples
      .map((amplitude, i) => {
        const height = Math.round(Math.sqrt(amplitude) * 19);
        return `M${(100 - samples.length + i) * 4 + 2},${21 - height}v${height * 2}`;
      })
      .join("");
  return (
    <div className="signal" data-speaking={meter.speech} data-clipping={meter.clipping}>
      <div className="trace">
        <svg viewBox="0 0 400 42" aria-hidden="true" preserveAspectRatio="none">
          <g stroke="currentColor" strokeWidth="2.6" strokeLinecap="round">
            <path d={path(meter.levels)} opacity="0.4" />
            <path d={path(meter.energy)} />
          </g>
        </svg>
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
  frame,
  liveInsertion = false,
}: {
  liveInsertion?: boolean;
  english: boolean;
  onInterrupted: () => void;
  frame?: (meter: Meter, words: string) => void;
}) {
  const installation = useEnglishInstallation();
  const [meter, setMeter] = useState<Meter>();
  const [visible, show] = useState(true);
  const interrupt = useEffectEvent(onInterrupted);
  const draft = useRef("");
  const share = useEffectEvent((state: Meter) =>
    frame?.(state, english && visible ? draft.current : ""),
  );
  useEffect(() => {
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    async function poll() {
      try {
        const state = await audio.meter();
        if (!active) return;
        if (state.interrupted) {
          interrupt();
          return;
        }
        setMeter(state);
        share(state);
        timer = setTimeout(poll, 70);
      } catch {
        if (active) interrupt();
      }
    }
    void poll();
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, []);
  return (
    <div className="live-input">
      {meter && <Signal meter={meter} />}
      {(english || liveInsertion) && meter && (
        <div className={english ? "captions" : undefined} hidden={!english}>
          {(visible || liveInsertion) && (
            <LiveWords
              key={installation}
              visible={english && visible}
              recordingId={meter.recordingId}
              changed={(value) => {
                draft.current = value;
              }}
            />
          )}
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
      )}
    </div>
  );
}
