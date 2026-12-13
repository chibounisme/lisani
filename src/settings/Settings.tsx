import { Mic, RotateCcw } from "lucide-react";
import { DictationSettings } from "../dictation/DictationSettings";
import type { DictationOptions } from "../dictation/useShortcut";
import { pages } from "../i18n/messages";
import { OpenAISettings } from "../openai/OpenAISettings";
import { MicrophonePicker } from "../ui/MicrophonePicker";
import { VoicePicker } from "../ui/VoicePicker";
import { Appearance } from "./Appearance";
import { EnglishDownloadNotice, EnglishModel } from "./EnglishModel";
import { Language } from "./Language";
import { Updates } from "./Updates";

const sections = [
  ["general", "General"],
  ["voice", "Voice"],
  ["dictation", "Dictation"],
  ["coaching", "Coaching"],
  ["privacy", "Privacy"],
] as const;

export type SettingsSection = (typeof sections)[number][0];
type Props = DictationOptions & {
  setup: () => void;
  testMic: () => void;
  dictate: () => void;
  section: SettingsSection;
  selectSection: (section: SettingsSection) => void;
};
type SwitchName =
  "captions" | "adaptive" | "narration" | "friendly" | "challenge" | "history" | "largeText";

export function Settings({
  settings,
  update,
  setup,
  testMic,
  dictate,
  shortcut,
  section,
  selectSection,
}: Props) {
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
        <button type="button" className="quiet" onClick={setup}>
          <RotateCcw /> Run setup again
        </button>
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
            <div className="settings-group glass">
              <Appearance theme={settings.theme} change={(theme) => update({ theme })} />
              {toggle("largeText", "Larger text")}
            </div>
            <div className="settings-group glass">
              <div className="settings-input">
                <MicrophonePicker
                  label="Microphone"
                  device={settings.device}
                  select={(device) => update({ device })}
                />
                <button type="button" className="secondary" onClick={testMic}>
                  Test microphone
                </button>
              </div>
              <Language english={settings.english} change={(english) => update({ english })} />
              {settings.english ? (
                <>
                  <EnglishModel />
                  {toggle("captions", "Live transcript", "Show draft words as you speak.")}
                </>
              ) : (
                <EnglishDownloadNotice />
              )}
            </div>
          </>
        )}
        {section === "voice" && (
          <>
            <div className="settings-group glass">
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
            <div className="settings-group glass">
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
          <div className="settings-group glass">
            <DictationSettings settings={settings} update={update} shortcut={shortcut} />
            <button type="button" className="secondary" onClick={dictate}>
              <Mic /> Try dictation
            </button>
          </div>
        )}
        {section === "coaching" && (
          <div className="settings-group glass">
            <OpenAISettings />
          </div>
        )}
        {section === "privacy" && (
          <>
            <div className="settings-group glass">
              {toggle(
                "history",
                "Offer to save a summary",
                "Choose separately whether to keep recordings, transcripts or notes.",
              )}
            </div>
            <Updates />
          </>
        )}
      </section>
    </div>
  );
}
