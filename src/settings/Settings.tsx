import { Info } from "lucide-react";
import { useState } from "react";
import { PartnerSettings } from "../conversation/PartnerSettings";
import type { Options } from "../conversation/partners";
import { shell } from "../i18n/shell";
import { useI18n } from "../i18n/useI18n";
import { LanguagePicker } from "../ui/LanguagePicker";
import { PageHeader } from "../ui/PageHeader";
import { SettingSwitch } from "../ui/SettingSwitch";
import { Appearance } from "./Appearance";
import { MicCheck } from "./MicCheck";

const sections = ["general", "providers", "conversation"] as const;
type SettingsSection = (typeof sections)[number];
type Props = Options & {
  about: (button: HTMLButtonElement) => void;
};

export function Settings({ settings, update, about }: Props) {
  const { language, pages } = useI18n();
  const copy = shell[language];
  const [section, selectSection] = useState<SettingsSection>("general");

  return (
    <>
      <PageHeader title={pages.settings} />
      <div className="settings surface">
        <fieldset className="tabs" aria-label={copy.sections}>
          {sections.map((id) => (
            <button
              key={id}
              id={`settings-${id}`}
              type="button"
              aria-pressed={id === section}
              aria-controls="settings-panel"
              onClick={() => selectSection(id)}
            >
              {copy[id]}
            </button>
          ))}
        </fieldset>
        <section id="settings-panel" aria-labelledby={`settings-${section}`}>
          {section === "general" && (
            <div className="settings-group settings-general">
              <LanguagePicker change={(appLanguage) => update({ appLanguage })} />
              <Appearance theme={settings.theme} change={(theme) => update({ theme })} />
              <MicCheck settings={settings} update={update} />
              <SettingSwitch
                label={copy.captions}
                detail={copy.captionsHelp}
                checked={settings.captions}
                onChange={(captions) => update({ captions })}
              />
              <SettingSwitch
                label={copy.summary}
                checked={settings.history}
                onChange={(history) => update({ history })}
              />
            </div>
          )}
          {(section === "providers" || section === "conversation") && (
            <PartnerSettings section={section} settings={settings} update={update} />
          )}
        </section>
      </div>
      <footer className="shortcuts-row">
        <button type="button" className="quiet" onClick={(event) => about(event.currentTarget)}>
          <Info /> {copy.about}
        </button>
      </footer>
    </>
  );
}
