import { Pause, Play, RotateCcw, Square, Wind } from "lucide-react";
import { breath } from "../i18n/breath";
import { useI18n } from "../i18n/useI18n";
import { Waves } from "../shell/Waves";
import { Button } from "../ui/Button";
import { StepTitle } from "../ui/StepTitle";
import { useEscape } from "../ui/useEscape";
import { WindowDrag } from "../ui/WindowDrag";
import { BreathWave } from "./BreathWave";
import { type Rhythm, useGuide } from "./useGuide";

export function Breath({ rhythm, onExit }: { rhythm: Rhythm; onExit: (done: boolean) => void }) {
  const { language, format } = useI18n();
  const copy = breath[language];
  const { guide, start, toggle } = useGuide(rhythm);
  const ready = guide.phase === "ready";
  const finished = guide.phase === "finished";
  useEscape(true, () => onExit(true));
  const title =
    guide.phase === "finished"
      ? copy.complete
      : guide.paused
        ? copy.paused
        : copy.cues[guide.phase];
  return (
    <main className="breath" aria-label={copy.title}>
      <WindowDrag />
      <Waves still />
      <div className="breath-content">
        <StepTitle>{title}</StepTitle>
        <BreathWave guide={guide}>
          {finished ? (
            <span dir="ltr">{format.duration(rhythm.minutes * 60000)}</span>
          ) : guide.seconds > 0 ? (
            <span role="timer" aria-label={ready ? copy.starts : copy.remaining} dir="auto">
              {format.count(guide.seconds)}
              {!ready && copy.unit}
            </span>
          ) : (
            <Wind />
          )}
        </BreathWave>
        {!ready && !finished && (
          <span role="timer" aria-label={copy.time} dir="ltr">
            {format.duration(guide.remaining * 1000)}
          </span>
        )}
        <div className="actions justify-center">
          {finished ? (
            <>
              <Button variant="link" onClick={() => onExit(false)}>
                {copy.configure}
              </Button>
              <Button onClick={() => onExit(true)}>{copy.done}</Button>
              <Button variant="primary" onClick={() => start(rhythm)}>
                <RotateCcw />
                {copy.restart}
              </Button>
            </>
          ) : (
            <>
              <Button onClick={() => onExit(false)}>
                <Square />
                {copy.stop}
              </Button>
              {!ready && (
                <Button
                  variant="primary"
                  aria-label={guide.paused ? copy.resume : copy.pause}
                  onClick={toggle}
                >
                  {guide.paused ? <Play /> : <Pause />}
                  {guide.paused ? copy.resume : copy.pause}
                </Button>
              )}
            </>
          )}
        </div>
      </div>
    </main>
  );
}
