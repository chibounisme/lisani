import { breath } from "../i18n/breath";
import { useI18n } from "../i18n/useI18n";
import { SegmentedControl } from "../ui/SegmentedControl";
import { counts, type Rhythm } from "./useGuide";

type Props = { rhythm: Rhythm; change: (rhythm: Rhythm) => void };

export function BreathSetup({ rhythm, change }: Props) {
  const { language, format } = useI18n();
  const copy = breath[language];
  return (
    <div className="breath-choices">
      <div>
        <span>{copy.duration}</span>
        <SegmentedControl
          label={copy.duration}
          value={String(rhythm.minutes)}
          options={[
            { id: "1", label: copy.one, dir: "auto" },
            { id: "5", label: copy.five, dir: "auto" },
          ]}
          onSelect={(id) => change({ ...rhythm, minutes: id === "1" ? 1 : 5 })}
        />
      </div>
      <div>
        <span>{copy.rhythm}</span>
        <SegmentedControl
          label={copy.rhythm}
          value={String(rhythm.pace)}
          options={counts.map((n) => ({
            id: String(n),
            label: format.count(n) + copy.unit,
            dir: "auto" as const,
          }))}
          onSelect={(id) => change({ ...rhythm, pace: counts.find((n) => String(n) === id) ?? 4 })}
        />
      </div>
    </div>
  );
}
