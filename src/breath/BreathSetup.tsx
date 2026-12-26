import { useState } from "react";
import { breath } from "../i18n/breath";
import { useI18n } from "../i18n/useI18n";
import { Button } from "../ui/Button";
import { SegmentedControl } from "../ui/SegmentedControl";
import { StepTitle } from "../ui/StepTitle";
import { useEscape } from "../ui/useEscape";
import { BreathWave } from "./BreathWave";
import { counts, type Rhythm } from "./useGuide";

type Props = { previous: Rhythm; start: (rhythm: Rhythm) => void; back: () => void };

export function BreathSetup({ previous, start, back }: Props) {
  const { language, format } = useI18n();
  const copy = breath[language];
  const [pace, setPace] = useState(previous.pace);
  const [minutes, setMinutes] = useState(previous.minutes);
  useEscape(true, back);
  const length = (n: number) => format.count(n) + copy.unit;
  return (
    <div className="today breath-setup">
      <StepTitle>{copy.title}</StepTitle>
      <BreathWave>
        <span dir="auto">{length(pace)}</span>
      </BreathWave>
      <div className="settings-group surface w-full">
        <div className="setting">
          <span>{copy.duration}</span>
          <SegmentedControl
            label={copy.duration}
            value={String(minutes)}
            options={[
              { id: "1", label: copy.one, dir: "auto" },
              { id: "5", label: copy.five, dir: "auto" },
            ]}
            onSelect={(id) => setMinutes(id === "1" ? 1 : 5)}
          />
        </div>
        <div className="setting">
          <span>{copy.rhythm}</span>
          <SegmentedControl
            label={copy.rhythm}
            value={String(pace)}
            options={counts.map((n) => ({ id: String(n), label: length(n), dir: "auto" as const }))}
            onSelect={(id) => setPace(counts.find((n) => String(n) === id) ?? 4)}
          />
        </div>
      </div>
      <Button className="breath-start" variant="primary" onClick={() => start({ pace, minutes })}>
        {copy.start}
      </Button>
      <p className="hint">{copy.note}</p>
    </div>
  );
}
