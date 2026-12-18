import { ArrowLeft, ChevronRight } from "lucide-react";
import { useState } from "react";
import { PartnerSettings } from "../conversation/PartnerSettings";
import type { Options } from "../conversation/partners";
import { pages } from "../i18n/messages";
import { OpenAISettings } from "../openai/OpenAISettings";
import { changeView } from "../ui/changeView";
import { PageHeader } from "../ui/PageHeader";
import { SettingSwitch } from "../ui/SettingSwitch";
import { useEscape } from "../ui/useEscape";
import { Appearance } from "./Appearance";
import { EnglishDownloadNotice, EnglishModel } from "./EnglishModel";
import { MicCheck } from "./MicCheck";

const sections = [
  ["general", "General"],
  ["providers", "Providers"],
  ["conversation", "Conversation"],
  ["coaching", "Coaching"],
  ["theme", "Theme"],
] as const;

type SettingsSection = (typeof sections)[number][0];
type Props = Options & {
  backToToday?: () => void;
  onSetup: () => void;
  about: (button: HTMLButtonElement) => void;
};

export function Settings({ settings, update, about, onSetup, backToToday }: Props) {
  const [section, selectSection] = useState<SettingsSection>(backToToday ? "providers" : "general");
  useEscape(!!backToToday, () => backToToday?.());

  return (
    <>
      <PageHeader title={pages.settings} step={!!backToToday} />
      <div className="settings surface">
        <fieldset className="tabs" aria-label="Settings sections">
          {sections.map(([id, label]) => (
            <button
              key={id}
              id={`settings-${id}`}
              type="button"
              aria-pressed={id === section}
              aria-controls="settings-panel"
              onClick={() => {
                if (id !== section) changeView(() => selectSection(id));
              }}
            >
              {label}
            </button>
          ))}
        </fieldset>
        <section id="settings-panel" aria-labelledby={`settings-${section}`}>
          {section === "general" && (
            <>
              <div className="settings-group">
                <MicCheck settings={settings} update={update} />
                <SettingSwitch
                  label="English transcripts"
                  checked={settings.english}
                  onChange={(english) => update({ english })}
                />
                {settings.english ? (
                  <>
                    <EnglishModel />
                    <SettingSwitch
                      label="Live transcript"
                      checked={settings.captions}
                      onChange={(captions) => update({ captions })}
                    />
                  </>
                ) : (
                  <EnglishDownloadNotice />
                )}
                <SettingSwitch
                  label="Offer to save a summary"
                  checked={settings.history}
                  onChange={(history) => update({ history })}
                />
              </div>
              <button
                type="button"
                className="setting about-button"
                onClick={(event) => about(event.currentTarget)}
              >
                About Lisani <ChevronRight />
              </button>
              <button type="button" className="setting about-button" onClick={onSetup}>
                Sample call and setup <ChevronRight />
              </button>
            </>
          )}
          {(section === "providers" || section === "conversation") && (
            <PartnerSettings section={section} settings={settings} update={update} />
          )}
          {section === "coaching" && (
            <div className="settings-group">
              <OpenAISettings settings={settings} update={update} />
            </div>
          )}
          {section === "theme" && (
            <div className="settings-group">
              <Appearance theme={settings.theme} change={(theme) => update({ theme })} />
              <SettingSwitch
                label="Larger text"
                checked={settings.largeText}
                onChange={(largeText) => update({ largeText })}
              />
            </div>
          )}
        </section>
      </div>
      {backToToday && (
        <div className="shortcuts-row">
          <button type="button" className="shortcut" onClick={backToToday}>
            <ArrowLeft /> Back to Today
          </button>
        </div>
      )}
    </>
  );
}
