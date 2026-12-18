import { appLanguage, type Language } from "../i18n/messages";
import { shell } from "../i18n/shell";
import { useI18n } from "../i18n/useI18n";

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
      <fieldset className="welcome-language" aria-label={label}>
        {choices.map(({ id, name, dir }) => (
          <button
            key={id}
            type="button"
            lang={id}
            dir={dir}
            aria-pressed={language === id}
            onClick={() => change(id)}
          >
            {name}
          </button>
        ))}
      </fieldset>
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
