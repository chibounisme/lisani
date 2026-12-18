import { Pause, Play } from "lucide-react";
import { useLayoutEffect } from "react";
import { format } from "../i18n/format";
import { StepTitle } from "../ui/StepTitle";
import { WindowDrag } from "../ui/WindowDrag";
import { BreathSetup } from "./BreathSetup";
import { BreathWave } from "./BreathWave";
import { useGuide } from "./useGuide";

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
  const active = guide && guide.phase !== "finished";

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
    <main className="breath" aria-label="Quick breath">
      {!standalone && <WindowDrag />}
      <div
        key={active ? "session" : "setup"}
        className={active ? "breath-content breath-session" : "breath-content"}
      >
        {!active ? (
          <>
            <StepTitle>
              {!guide
                ? "Quick breath"
                : guide.minutes === 1
                  ? "A minute has passed."
                  : "Five minutes have passed."}
            </StepTitle>
            <BreathWave />
            <BreathSetup previous={guide} start={start} />
          </>
        ) : (
          <>
            <StepTitle>{guide.paused ? "Paused" : cues[guide.phase]}</StepTitle>
            <div className="breath-count">
              {guide.seconds > 0 && (
                <span
                  role="timer"
                  aria-label={guide.phase === "ready" ? "Starts in" : "Breath remaining"}
                  dir="ltr"
                >
                  {format.count(guide.seconds)}
                  <small>s</small>
                </span>
              )}
            </div>
            <BreathWave
              pace={guide.pace}
              start={guide.phase === "in" || guide.phase === "out" ? guide.start : undefined}
              pausedAt={guide.paused ? guide.now : undefined}
            />
            <div className="breath-clock">
              <button
                type="button"
                onClick={toggle}
                aria-label={guide.paused ? "Resume" : "Pause"}
                title={guide.paused ? "Resume" : "Pause"}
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
              </button>
              <span role="timer" aria-label="Time remaining" dir="ltr">
                {format.duration(guide.remaining * 1_000)}
              </span>
            </div>
          </>
        )}
        {error && <p role="alert">{error}</p>}
        <button type="button" className="quiet mt-3" aria-keyshortcuts="Escape" onClick={onExit}>
          Done
        </button>
      </div>
    </main>
  );
}
