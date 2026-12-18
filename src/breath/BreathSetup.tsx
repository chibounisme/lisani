import { Play } from "lucide-react";
import { useState } from "react";
import { breath } from "../i18n/breath";
import { useI18n } from "../i18n/useI18n";

import { counts, type Rhythm } from "./useGuide";

type Props = { previous?: Rhythm; start: (rhythm: Rhythm) => void };

export function BreathSetup({ previous, start }: Props) {
  const { language, format, breathPace } = useI18n();
  const copy = breath[language];
  const [pace, setPace] = useState<Rhythm["pace"]>(previous?.pace ?? 4);
  const [minutes, setMinutes] = useState<Rhythm["minutes"]>(previous?.minutes ?? 1);

  return (
    <div className="breath-setup">
      <div className="breath-choice">
        <span id="rhythm">{copy.rhythm}</span>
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
              <span dir="auto">
                {format.count(count)}
                {copy.unit}
              </span>
            </label>
          ))}
        </fieldset>
        <small dir="auto">{breathPace(pace)}</small>
      </div>
      <div className="breath-choice">
        <span id="duration">{copy.duration}</span>
        <fieldset className="segments" aria-labelledby="duration">
          {([1, 5] as const).map((length) => (
            <label key={length}>
              <input
                type="radio"
                name="duration"
                checked={minutes === length}
                onChange={() => setMinutes(length)}
              />
              <span dir="auto">{length === 1 ? copy.one : copy.five}</span>
            </label>
          ))}
        </fieldset>
      </div>
      <button
        type="button"
        className="primary prominent breath-start"
        onClick={() => start({ minutes, pace })}
      >
        <Play aria-hidden="true" /> {previous ? copy.restart : copy.start}
      </button>
      <p className="breath-note">{copy.note}</p>
    </div>
  );
}
