import { Play } from "lucide-react";
import { useState } from "react";
import { format } from "../i18n/format";
import { breathPace } from "../i18n/messages";
import { counts, type Rhythm } from "./useGuide";

type Props = { previous?: Rhythm; start: (rhythm: Rhythm) => void };

export function BreathSetup({ previous, start }: Props) {
  const [pace, setPace] = useState<Rhythm["pace"]>(previous?.pace ?? 4);
  const [minutes, setMinutes] = useState<Rhythm["minutes"]>(previous?.minutes ?? 1);

  return (
    <div className="breath-setup">
      <div className="breath-choice">
        <span id="rhythm">Rhythm</span>
        <fieldset className="segments" aria-labelledby="rhythm">
          {counts.map((count) => (
            <label key={count}>
              <input
                type="radio"
                name="pace"
                checked={pace === count}
                onChange={() => setPace(count)}
                aria-label={breathPace(count)}
              />
              <span dir="ltr">{format.count(count)}s</span>
            </label>
          ))}
        </fieldset>
        <small dir="auto">{breathPace(pace)}</small>
      </div>
      <div className="breath-choice">
        <span id="duration">Duration</span>
        <fieldset className="segments" aria-labelledby="duration">
          {([1, 5] as const).map((length) => (
            <label key={length}>
              <input
                type="radio"
                name="duration"
                checked={minutes === length}
                onChange={() => setMinutes(length)}
              />
              <span dir="auto">{length === 1 ? "1 minute" : "5 minutes"}</span>
            </label>
          ))}
        </fieldset>
      </div>
      <button
        type="button"
        className="primary prominent breath-start"
        onClick={() => start({ minutes, pace })}
      >
        <Play aria-hidden="true" /> {previous ? "Start again" : "Start"}
      </button>
      <p className="breath-note">If you feel dizzy or uneasy, stop and breathe normally.</p>
    </div>
  );
}
