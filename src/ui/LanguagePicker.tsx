import { appLanguage, type Language } from "../i18n/messages";
import { shell } from "../i18n/shell";
import { useI18n } from "../i18n/useI18n";
import { SegmentedControl } from "./SegmentedControl";

const choices = [
  { id: "en", name: "English", dir: "ltr" },
  { id: "ar", name: "العربية", dir: "rtl" },
] as const;

export function LanguagePicker({
  change,
  compact = false,
}: {
  change: (language: Language) => void;
  compact?: boolean;
}) {
  const { language } = useI18n();
  const label = shell[language].appLanguage;
  if (compact)
    return (
      <SegmentedControl
        label={label}
        options={choices.map(({ id, name, dir }) => ({ id, label: name, dir, lang: id }))}
        value={language}
        onSelect={change}
      />
    );
  return (
    <label className="setting">
      <span>{label}</span>
      <select
        name="appLanguage"
        value={language}
        onChange={(event) => change(appLanguage(event.currentTarget.value))}
      >
        {choices.map(({ id, name, dir }) => (
          <option key={id} value={id} lang={id} dir={dir}>
            {name}
          </option>
        ))}
      </select>
    </label>
  );
}
