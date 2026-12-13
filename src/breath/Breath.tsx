import {
  AudioLines,
  ChevronDown,
  MessageCircle,
  Pause,
  Phone,
  Play,
  Volume2,
  VolumeX,
} from "lucide-react";
import { useLayoutEffect } from "react";
import { format } from "../i18n/format";
import { breathPace } from "../i18n/messages";
import { StepTitle } from "../ui/StepTitle";
import { Cove } from "./Cove";
import { counts, useGuide } from "./useGuide";
import { useSpokenCue } from "./useSpokenCue";
import "../styles/breath.css";

type Props = {
  onExit: () => void;
  start: (mode: "pacing" | "call" | "free") => void;
  standalone?: boolean;
  error?: string;
};

const handoffs = [
  ["free", MessageCircle, "Practice my first line", "First line"],
  ["call", Phone, "Practice call", "Call"],
  ["pacing", AudioLines, "Pace a sentence", "Pace"],
] as const;

export function Breath({ onExit, start, standalone, error }: Props) {
  const timer = useGuide();
  const { minutes, phase, rest, pace } = timer;
  const finished = phase === "finished";
  const paused = phase === "paused";

  useLayoutEffect(() => {
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key !== "Escape" || event.isComposing || event.defaultPrevented || event.repeat)
        return;
      event.preventDefault();
      onExit();
    }
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [onExit]);

  const [heading, instruction] = (
    {
      finished: [
        minutes === 1 ? "A minute has passed." : "Five minutes have passed.",
        "Try your opening line aloud.",
      ],
      ready: ["Let your shoulders settle.", "Follow the count if it feels easy."],
      paused: ["Paused", "Breathe normally."],
      rest: ["Let your hands rest.", "Notice a sound nearby."],
      free: ["At your own pace", "Let your breathing return to normal."],
      in: ["Breathe in", "Gently through your nose."],
      out: ["Breathe out", "Softly through your mouth."],
    } as const
  )[phase];
  const cue = rest || paused ? null : finished ? "At your own pace" : heading;
  const voice = useSpokenCue(cue, timer.cueUntil);

  return (
    <div className="breath">
      <header
        className="toolbar breath-header"
        data-tauri-drag-region={standalone ? undefined : ""}
      >
        <button
          type="button"
          className="quiet breath-voice"
          title={voice.active ? "Mute breathing cues" : "Hear each breathing cue"}
          aria-pressed={voice.active}
          onClick={voice.toggle}
        >
          {voice.active ? <Volume2 /> : <VolumeX />}
          Spoken cues
        </button>
        <button type="button" className="secondary" onClick={onExit}>
          Done
        </button>
      </header>
      {error && <p role="alert">{error}</p>}
      {voice.warning && <p role="status">{voice.warning}</p>}
      <main className="breath-content" aria-label="Quick breath">
        <div className="breath-panel glass">
          <div className="breath-bar">
            {!finished && (
              <div className="breath-clock">
                <button
                  type="button"
                  onClick={timer.toggle}
                  aria-label={paused ? "Resume" : "Pause"}
                  title={paused ? "Resume" : "Pause"}
                >
                  {paused ? <Play /> : <Pause />}
                </button>
                <span role="timer" aria-label="Time remaining" dir="ltr">
                  {format.duration(timer.remaining * 1000)}
                </span>
              </div>
            )}
            <fieldset className="breath-duration" aria-label="Quiet time">
              {([1, 5] as const).map((length) => (
                <button
                  key={length}
                  type="button"
                  dir="auto"
                  aria-pressed={!finished && length === minutes}
                  onClick={() => {
                    if (finished || length !== minutes) timer.start(length);
                  }}
                >
                  {length === 1
                    ? finished
                      ? "Another minute"
                      : "1 minute"
                    : finished
                      ? "5 more minutes"
                      : "5 minutes"}
                </button>
              ))}
            </fieldset>
          </div>
          <Cove started={timer.started} pace={pace} />
          <div className="breath-script">
            <StepTitle>{heading}</StepTitle>
            <p>{instruction}</p>
            {!finished && !rest && (
              <div className="breath-beats" aria-hidden="true">
                {[1, 2, 3, 4, 5].slice(0, pace).map((beat) => (
                  <span key={beat} data-lit={beat <= timer.beat} />
                ))}
              </div>
            )}
            {finished ? (
              <p className="breath-note">“I’m calling about Tuesday’s appointment.”</p>
            ) : (
              !rest && (
                <p className="breath-note">
                  If you feel dizzy or uneasy, stop and breathe normally.
                </p>
              )
            )}
          </div>
          {!finished && (
            <div className="breath-options">
              {!rest && (
                <div className="breath-pace">
                  <select
                    aria-label="Breathing pace"
                    value={pace}
                    onChange={(event) => timer.choosePace(event.target.value)}
                  >
                    {counts.map((count) => (
                      <option key={count} value={count}>
                        {breathPace(count)}
                      </option>
                    ))}
                  </select>
                  <ChevronDown aria-hidden="true" />
                </div>
              )}
              <button type="button" onClick={timer.switchRest}>
                {rest ? "Try gentle breathing" : "Rest your hands"}
              </button>
            </div>
          )}
        </div>
        <div className="breath-actions actions">
          {handoffs.map(([action, Icon, title, compact]) => (
            <button key={action} type="button" onClick={() => start(action)} aria-label={title}>
              <Icon /> <span>{title}</span>
              <span>{compact}</span>
            </button>
          ))}
        </div>
      </main>
    </div>
  );
}
