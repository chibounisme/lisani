import { ArrowLeft, ChevronRight } from "lucide-react";
import { useState } from "react";
import { PartnerSettings } from "../conversation/PartnerSettings";
import type { Options } from "../conversation/partners";
import { pages } from "../i18n/messages";
import { changeView } from "../ui/changeView";
import { PageHeader } from "../ui/PageHeader";
import { SettingSwitch } from "../ui/SettingSwitch";
import { useEscape } from "../ui/useEscape";
import { Appearance } from "./Appearance";
import { MicCheck } from "./MicCheck";
import { useSpeech } from "./useSpeech";

const sections = [
  ["general", "General"],
  ["providers", "Providers"],
  ["conversation", "Conversation"],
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
  const speech = useSpeech(section === "general");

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
                <Appearance theme={settings.theme} change={(theme) => update({ theme })} />
                <MicCheck settings={settings} update={update} />
                {speech.status === "ready" && (
                  <SettingSwitch
                    label="Live captions"
                    detail="Use this device’s English speech recognition for captions and review."
                    checked={settings.captions}
                    onChange={(captions) => update({ captions })}
                  />
                )}
                {speech.status === "permission" && (
                  <button type="button" className="link" onClick={speech.request}>
                    Allow English speech recognition
                  </button>
                )}
                {speech.status === "denied" && (
                  <p className="hint">
                    To use live captions, allow speech recognition in System Settings.
                  </p>
                )}
                <SettingSwitch
                  label="Offer to save a summary"
                  checked={settings.history}
                  onChange={(history) => update({ history })}
                />
              </div>
              <button
                type="button"
                className="setting"
                onClick={(event) => about(event.currentTarget)}
              >
                About Lisani <ChevronRight />
              </button>
              <button type="button" className="setting" onClick={onSetup}>
                Sample call and setup <ChevronRight />
              </button>
            </>
          )}
          {(section === "providers" || section === "conversation") && (
            <PartnerSettings section={section} settings={settings} update={update} />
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
