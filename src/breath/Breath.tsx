import { Pause, Play, Square, X } from "lucide-react";
import { useLayoutEffect } from "react";
import { format } from "../i18n/format";
import { IconButton } from "../ui/IconButton";
import { StepTitle } from "../ui/StepTitle";
import { WindowDrag } from "../ui/WindowDrag";
import { BreathSetup } from "./BreathSetup";
import { BreathWave } from "./BreathWave";
import { countdown, useGuide } from "./useGuide";

type Props = {
  onExit: () => void;
  standalone?: boolean;
  error?: string;
};

const cues = {
  ready: "Get ready",
  in: "Breathe in",
  out: "Breathe out",
  free: "At your own pace",
};

export function Breath({ onExit, standalone, error }: Props) {
  const { start, toggle, guide } = useGuide();
  const ready = guide?.phase === "ready";
  const active = guide && guide.phase !== "finished" && !ready;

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

  return (
    <main className={standalone ? "breath" : "breath breath-page"} aria-label="Quick breath">
      {!standalone && <WindowDrag />}
      <div className={active || ready ? "breath-content breath-session" : "breath-content"}>
        {ready ? (
          <div className="breath-countdown" key="ready">
            <StepTitle>{cues.ready}</StepTitle>
            <svg viewBox="0 0 120 120" aria-hidden="true">
              <linearGradient id="countdown-hue" x2="1" y2="1">
                <stop stopColor="var(--sky)" />
                <stop offset=".55" stopColor="var(--blue)" />
                <stop offset="1" stopColor="var(--gold)" />
              </linearGradient>
              <circle cx="60" cy="60" r="58" stroke="var(--color-line)" />
              <circle
                cx="60"
                cy="60"
                r="58"
                stroke="url(#countdown-hue)"
                pathLength="1"
                style={{ animationDuration: `${countdown}ms` }}
              />
            </svg>
            <span role="timer" aria-label="Starts in" key={guide.seconds}>
              {format.count(guide.seconds)}
            </span>
          </div>
        ) : (
          <div className="breath-cue" key={active ? "session" : "setup"}>
            {active ? (
              <>
                <StepTitle>{guide.paused ? "Paused" : cues[guide.phase]}</StepTitle>
                <div className="breath-count">
                  {guide.seconds > 0 && (
                    <span role="timer" aria-label="Breath remaining" dir="ltr">
                      {format.count(guide.seconds)}
                      <small>s</small>
                    </span>
                  )}
                </div>
              </>
            ) : (
              <StepTitle>
                {!guide
                  ? "Quick breath"
                  : guide.minutes === 1
                    ? "A minute has passed."
                    : "Five minutes have passed."}
              </StepTitle>
            )}
          </div>
        )}
        <BreathWave guide={ready ? undefined : guide} />
        {active ? (
          <div className="call-controls breath-clock">
            <span role="timer" aria-label="Time remaining" dir="ltr">
              {format.duration(guide.remaining * 1_000)}
            </span>
            <IconButton
              className="record-button"
              onClick={toggle}
              label={guide.paused ? "Resume" : "Pause"}
            >
              <svg className="breath-progress" viewBox="0 0 48 48" aria-hidden="true">
                <circle
                  cx="24"
                  cy="24"
                  r="23"
                  pathLength={guide.minutes * 60}
                  strokeDasharray={`${guide.remaining} ${guide.minutes * 60}`}
                />
              </svg>
              {guide.paused ? <Play /> : <Pause />}
            </IconButton>
            <IconButton
              className="breath-stop"
              label="Stop"
              aria-keyshortcuts="Escape"
              onClick={onExit}
            >
              <Square fill="currentColor" />
            </IconButton>
          </div>
        ) : (
          <>
            {!ready && <BreathSetup previous={guide} start={start} />}
            <IconButton
              className="breath-close"
              label={ready ? "Stop" : "Done"}
              aria-keyshortcuts="Escape"
              onClick={onExit}
            >
              <X />
            </IconButton>
          </>
        )}
        {error && <p role="alert">{error}</p>}
      </div>
    </main>
  );
}
