import { ArrowLeft, ChevronRight } from "lucide-react";
import { PartnerSettings } from "../conversation/PartnerSettings";
import type { Options } from "../conversation/partners";
import { pages } from "../i18n/messages";
import { OpenAISettings } from "../openai/OpenAISettings";
import { PageHeader } from "../ui/PageHeader";
import { SavedKeys } from "../ui/SavedKeys";
import { useEscape } from "../ui/useEscape";
import { Appearance } from "./Appearance";
import { EnglishDownloadNotice, EnglishModel } from "./EnglishModel";
import { MicCheck } from "./MicCheck";

const sections = [
  ["general", "General"],
  ["conversation", "Conversation"],
  ["coaching", "Coaching"],
] as const;

export type SettingsSection = (typeof sections)[number][0];
type Props = Options & {
  section: SettingsSection;
  onSetup: () => void;
  about: (button: HTMLButtonElement) => void;
  backToToday?: () => void;
  selectSection: (section: SettingsSection) => void;
};
type SwitchName = "english" | "captions" | "history" | "largeText" | "waves";

export function Settings({
  settings,
  update,
  section,
  about,
  onSetup,
  backToToday,
  selectSection,
}: Props) {
  useEscape(!!backToToday, () => backToToday?.());
  function toggle(name: SwitchName, label: string, detail?: string) {
    return (
      <label className="setting">
        <span>
          {label}
          {detail && (
            <span className="sub" id={`${name}-hint`}>
              {detail}
            </span>
          )}
        </span>
        <input
          type="checkbox"
          role="switch"
          aria-checked={settings[name]}
          aria-label={label}
          aria-describedby={detail ? `${name}-hint` : undefined}
          checked={settings[name]}
          onChange={(event) => update({ [name]: event.target.checked })}
        />
      </label>
    );
  }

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
                if (id !== section) selectSection(id);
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
                {toggle("largeText", "Larger text")}
                {toggle("waves", "Show background waves")}
              </div>
              <div className="settings-group">
                <MicCheck settings={settings} update={update} />
                {toggle("english", "English transcripts")}
                {settings.english ? (
                  <>
                    <EnglishModel />
                    {toggle("captions", "Live transcript")}
                  </>
                ) : (
                  <EnglishDownloadNotice />
                )}
                {toggle("history", "Offer to save a summary")}
              </div>
              <SavedKeys />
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
          {section === "conversation" && <PartnerSettings settings={settings} update={update} />}
          {section === "coaching" && (
            <div className="settings-group">
              <OpenAISettings settings={settings} update={update} />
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
