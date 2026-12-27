import { appLanguage, directions, type Language, languages } from "../i18n/languages";
import { shell } from "../i18n/shell";
import { useI18n } from "../i18n/useI18n";
import { SegmentedControl } from "./SegmentedControl";

const choices = (Object.keys(languages) as Language[]).map((id) => ({
  id,
  name: languages[id].name,
  dir: directions[id],
}));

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
