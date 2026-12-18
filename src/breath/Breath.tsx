import { Pause, Play, Square, X } from "lucide-react";
import { useLayoutEffect } from "react";
import { breath } from "../i18n/breath";
import { useI18n } from "../i18n/useI18n";
import { IconButton } from "../ui/IconButton";
import { StepTitle } from "../ui/StepTitle";
import { WindowDrag } from "../ui/WindowDrag";
import { BreathSetup } from "./BreathSetup";
import { BreathWave } from "./BreathWave";
import { useGuide } from "./useGuide";

export function Breath({ onExit }: { onExit: () => void }) {
  const { language, format } = useI18n();
  const copy = breath[language];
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
    <main className="breath" aria-label={copy.title}>
      <WindowDrag />
      <div className={active || ready ? "breath-content breath-session" : "breath-content"}>
        {ready ? (
          <div className="breath-countdown" key="ready">
            <StepTitle>{copy.cues.ready}</StepTitle>
            <span role="timer" aria-label={copy.starts} key={guide.seconds}>
              {format.count(guide.seconds)}
            </span>
          </div>
        ) : (
          <div className="breath-cue" key={active ? "session" : "setup"}>
            {active ? (
              <>
                <StepTitle>{guide.paused ? copy.paused : copy.cues[guide.phase]}</StepTitle>
                <div className="breath-count">
                  {guide.seconds > 0 && (
                    <span role="timer" aria-label={copy.remaining} dir="auto">
                      {format.count(guide.seconds)}
                      <small>{copy.unit}</small>
                    </span>
                  )}
                </div>
              </>
            ) : (
              <StepTitle>
                {!guide ? copy.title : guide.minutes === 1 ? copy.oneElapsed : copy.fiveElapsed}
              </StepTitle>
            )}
          </div>
        )}
        <BreathWave guide={guide} />
        {active ? (
          <div className="call-controls breath-clock">
            <span role="timer" aria-label={copy.time} dir="ltr">
              {format.duration(guide.remaining * 1_000)}
            </span>
            <IconButton
              className="record-button"
              onClick={toggle}
              label={guide.paused ? copy.resume : copy.pause}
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
              label={copy.stop}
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
              label={ready ? copy.stop : copy.done}
              aria-keyshortcuts="Escape"
              onClick={onExit}
            >
              <X />
            </IconButton>
          </>
        )}
      </div>
    </main>
  );
}
