import { useState } from "react";
import { PartnerSettings } from "../conversation/PartnerSettings";
import type { Options } from "../conversation/partners";
import { shell } from "../i18n/shell";
import { useI18n } from "../i18n/useI18n";
import { LanguagePicker } from "../ui/LanguagePicker";
import { PageHeader } from "../ui/PageHeader";
import { SegmentedControl } from "../ui/SegmentedControl";
import { SettingSwitch } from "../ui/SettingSwitch";
import { Appearance } from "./Appearance";
import { MicCheck } from "./MicCheck";

const sections = ["general", "providers", "conversation"] as const;
type SettingsSection = (typeof sections)[number];

export function Settings({ settings, update }: Options) {
  const { language, pages } = useI18n();
  const copy = shell[language];
  const [section, selectSection] = useState<SettingsSection>("general");

  return (
    <>
      <PageHeader title={pages.settings} />
      <div className="settings">
        <SegmentedControl
          label={copy.sections}
          options={sections.map((id) => ({ id, label: copy[id] }))}
          value={section}
          onSelect={selectSection}
        />
        <section id="settings-panel" aria-label={copy[section]}>
          {section === "general" ? (
            <>
              <div className="settings-group surface">
                <LanguagePicker change={(appLanguage) => update({ appLanguage })} />
                <Appearance theme={settings.theme} change={(theme) => update({ theme })} />
                <MicCheck settings={settings} update={update} />
              </div>
              <div className="grid gap-2">
                <h2>{pages.today}</h2>
                <div className="settings-group surface">
                  <SettingSwitch
                    label={copy.captions}
                    checked={settings.captions}
                    onChange={(captions) => update({ captions })}
                  />
                  <SettingSwitch
                    label={copy.summary}
                    checked={settings.history}
                    onChange={(history) => update({ history })}
                  />
                </div>
              </div>
            </>
          ) : (
            <PartnerSettings section={section} settings={settings} update={update} />
          )}
        </section>
      </div>
    </>
  );
}
