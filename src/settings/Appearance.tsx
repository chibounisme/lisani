import { shell } from "../i18n/shell";
import { useI18n } from "../i18n/useI18n";
import type { Preferences } from "../preferences";
import { SegmentedControl } from "../ui/SegmentedControl";

export function Appearance({
  theme,
  change,
}: {
  theme: Preferences["theme"];
  change: (theme: Preferences["theme"]) => void;
}) {
  const copy = shell[useI18n().language];
  const choices = [
    { id: "system", label: copy.system },
    { id: "light", label: copy.light },
    { id: "dark", label: copy.dark },
  ] as const;
  return (
    <div className="setting">
      <span>{copy.theme}</span>
      <SegmentedControl label={copy.theme} options={choices} value={theme} onSelect={change} />
    </div>
  );
}
