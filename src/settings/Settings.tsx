import { ChevronRight } from "lucide-react";
import { PartnerSettings } from "../conversation/PartnerSettings";
import { DictationSettings } from "../dictation/DictationSettings";
import type { DictationOptions } from "../dictation/useShortcut";
import { keyMessages, pages } from "../i18n/messages";
import { useKeys } from "../openai/Access";
import { OpenAISettings } from "../openai/OpenAISettings";
import { VoicePicker } from "../ui/VoicePicker";
import { Appearance } from "./Appearance";
import { EnglishDownloadNotice, EnglishModel } from "./EnglishModel";
import { Language } from "./Language";
import { MicCheck, type MicOptions } from "./MicCheck";

const sections = [
  ["general", "General"],
  ["conversation", "Conversation"],
  ["voice", "Voice"],
  ["dictation", "Dictation"],
  ["coaching", "Coaching"],
] as const;

export type SettingsSection = (typeof sections)[number][0];
type Props = DictationOptions &
  Pick<MicOptions, "micTest"> & {
    review?: () => void;
    forget?: () => void;
    section: SettingsSection;
    about: () => void;
    selectSection: (section: SettingsSection) => void;
  };
type SwitchName =
  "captions" | "adaptive" | "narration" | "friendly" | "challenge" | "history" | "largeText";

export function Settings({
  settings,
  update,
  review,
  forget,
  micTest,
  shortcut,
  section,
  about,
  selectSection,
}: Props) {
  const { manage } = useKeys();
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
    <div className="settings">
      <header className="page-title">
        <h1>{pages.settings}</h1>
      </header>
      <fieldset className="tabs" aria-label="Settings sections">
        {sections.map(([id, label]) => (
          <button
            key={id}
            id={`settings-${id}`}
            type="button"
            aria-label={id === "dictation" ? "Dictation settings" : undefined}
            aria-pressed={id === section}
            aria-controls="settings-panel"
            onClick={() => selectSection(id)}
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
            </div>
            <div className="settings-group">
              <MicCheck settings={settings} update={update} micTest={micTest} />
              <Language english={settings.english} change={(english) => update({ english })} />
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
            <button
              type="button"
              className="setting settings-dialog"
              aria-haspopup="dialog"
              disabled={micTest.state.phase !== "ready"}
              onClick={() => manage()}
            >
              {keyMessages.title} <ChevronRight />
            </button>
            <button
              type="button"
              className="setting settings-dialog"
              aria-haspopup="dialog"
              disabled={micTest.state.phase !== "ready"}
              onClick={about}
            >
              About Lisani <ChevronRight />
            </button>
          </>
        )}
        {section === "conversation" && (
          <PartnerSettings
            settings={settings}
            update={update}
            disabled={micTest.state.phase !== "ready"}
          />
        )}
        {section === "voice" && (
          <>
            <div className="settings-group">
              <VoicePicker settings={settings} update={update} />
              <label className="setting">
                Reading speed
                <select
                  value={settings.rate}
                  onChange={(e) => update({ rate: Number(e.target.value) })}
                >
                  <option value="0.8">Slower</option>
                  <option value="1">Normal</option>
                  <option value="1.2">Faster</option>
                </select>
              </label>
              {toggle("narration", "Read prompts aloud automatically")}
            </div>
            <div className="settings-group">
              {settings.english &&
                toggle(
                  "adaptive",
                  "Respond to my answer",
                  "Use my words to choose a follow-up question.",
                )}
              {toggle("friendly", "Friendlier follow-ups")}
              {toggle("challenge", "Ask a harder follow-up")}
            </div>
          </>
        )}
        {section === "dictation" && (
          <div className="settings-group">
            <DictationSettings
              settings={settings}
              update={update}
              shortcut={shortcut}
              review={review}
              forget={forget}
            />
          </div>
        )}
        {section === "coaching" && (
          <div className="settings-group">
            <OpenAISettings settings={settings} update={update} />
          </div>
        )}
      </section>
    </div>
  );
}
