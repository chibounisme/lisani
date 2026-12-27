import { Pause, Play, RotateCcw } from "lucide-react";
import { useEffectEvent, useLayoutEffect, useRef } from "react";
import { breath } from "../i18n/breath";
import { useI18n } from "../i18n/useI18n";
import { Button } from "../ui/Button";
import { PageHeader } from "../ui/PageHeader";
import { StepTitle } from "../ui/StepTitle";
import { useEscape } from "../ui/useEscape";
import { BreathSetup } from "./BreathSetup";
import { BreathWave } from "./BreathWave";
import type { Guide, useGuide } from "./useGuide";

type Props = ReturnType<typeof useGuide> & { back: () => void };

export function Breath({ rhythm, change, guide, start, stop, toggle, finished, back }: Props) {
  const { language } = useI18n();
  const copy = breath[language];
  const label = finished ? copy.restart : copy.start;
  const play = useRef<HTMLButtonElement>(null);
  useEscape(true, back);
  useLayoutEffect(() => {
    if (finished) play.current?.focus({ preventScroll: true });
  }, [finished]);

  return (
    <div className={`page page-wide breath-content${guide ? "" : " breath-setup"}`}>
      {!guide && <PageHeader step title={copy.title} />}
      <div className="breath-stage">
        <BreathWave guide={guide} pace={rhythm.pace}>
          {guide ? (
            <Cue guide={guide} />
          ) : (
            <Button
              variant="plain"
              className="breath-start"
              ref={play}
              title={label}
              onClick={start}
            >
              {finished ? <RotateCcw /> : <Play fill="currentColor" />}
              <span className="sr-only">{label}</span>
            </Button>
          )}
        </BreathWave>
        {guide ? (
          <Controls guide={guide} stop={stop} toggle={toggle} />
        ) : (
          <BreathSetup rhythm={rhythm} change={change} />
        )}
      </div>
    </div>
  );
}

function Cue({ guide }: { guide: Guide }) {
  const { language, format } = useI18n();
  const copy = breath[language];
  const paused = guide.pausedAt !== undefined;
  const ready = guide.phase === "ready";
  return (
    <div className="breath-cue">
      <StepTitle>{paused ? copy.paused : copy.cues[guide.phase]}</StepTitle>
      {!paused && (
        <span role="timer" aria-label={ready ? copy.starts : copy.remaining} dir="auto">
          {ready ? format.count(guide.seconds) : copy.seconds(guide.seconds)}
        </span>
      )}
      {!ready && (
        <span
          className={paused ? undefined : "sr-only"}
          role="timer"
          aria-label={copy.time}
          dir="ltr"
        >
          {format.duration(guide.remaining * 1000)}
        </span>
      )}
    </div>
  );
}

function Controls({ guide, stop, toggle }: { guide: Guide; stop: () => void; toggle: () => void }) {
  const { language } = useI18n();
  const copy = breath[language];
  const paused = guide.pausedAt !== undefined;
  const label = paused ? copy.resume : copy.pause;
  const ready = guide.phase === "ready";
  const onToggle = useEffectEvent(toggle);
  useLayoutEffect(() => {
    if (ready) return;
    function shortcut(event: KeyboardEvent) {
      if (
        event.key !== " " ||
        event.defaultPrevented ||
        event.isComposing ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey ||
        event.shiftKey
      )
        return;
      if (
        event.target instanceof Element &&
        event.target.closest("input, textarea, select, button, a, [contenteditable=true]")
      )
        return;
      event.preventDefault();
      if (!event.repeat) onToggle();
    }
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, [ready]);

  return (
    <div className="breath-controls">
      {!ready && (
        <Button
          variant="plain"
          className={paused ? "breath-resume" : "breath-pause"}
          aria-label={label}
          aria-keyshortcuts="Space"
          title={label}
          onClick={toggle}
        >
          {paused ? <Play fill="currentColor" /> : <Pause fill="currentColor" />}
        </Button>
      )}
      <Button variant="plain" className="breath-stop" onClick={stop}>
        {copy.stop}
      </Button>
    </div>
  );
}
