import { type DictationOptions, DictationSettings } from "../dictation/DictationSettings";
import { pages } from "../i18n/messages";
import { OpenAISettings } from "../openai/OpenAISettings";
import { MicrophonePicker } from "../ui/MicrophonePicker";
import { VoicePicker } from "../ui/VoicePicker";
import { Appearance } from "./Appearance";
import { EnglishDownloadNotice, EnglishModel } from "./EnglishModel";
import { Language } from "./Language";
import { Updates } from "./Updates";

const sections = [
  ["appearance", "Appearance"],
  ["microphone", "Microphone"],
  ["practice", pages.practice],
  ["dictation", "Dictation"],
  ["privacy", "Privacy"],
  ["openai", "OpenAI"],
  ["updates", "Updates"],
] as const;

type Props = DictationOptions & { setup: () => void; testMic: () => void; dictate: () => void };
type SwitchName =
  "captions" | "adaptive" | "narration" | "friendly" | "challenge" | "history" | "largeText";
export function Settings({ settings, update, setup, testMic, dictate, shortcut }: Props) {
  function toggle(name: SwitchName, label: string, detail?: string) {
    return (
      <label className="setting">
        <span>
          {label}
          {detail && <span className="sub">{detail}</span>}
        </span>
        <input
          type="checkbox"
          role="switch"
          aria-checked={settings[name]}
          aria-label={label}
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
        <button type="button" className="secondary" onClick={setup}>
          Run setup again
        </button>
      </header>
      <nav aria-label="Settings sections" className="settings-nav">
        {sections.map(([id, label]) => (
          <button
            key={id}
            className="quiet"
            aria-label={`Go to ${label}`}
            type="button"
            onClick={() => {
              const title = document.getElementById(id);
              title?.focus({ preventScroll: true });
              title?.scrollIntoView({ block: "start" });
            }}
          >
            {label}
          </button>
        ))}
      </nav>
      <section>
        <h2 id="appearance" tabIndex={-1}>
          Appearance
        </h2>
        <Appearance theme={settings.theme} change={(theme) => update({ theme })} />
        {toggle("largeText", "Larger text")}
      </section>
      <section>
        <div className="bar">
          <h2 id="microphone" tabIndex={-1}>
            Microphone
          </h2>
          <button type="button" className="secondary" onClick={testMic}>
            Test microphone
          </button>
        </div>
        <MicrophonePicker
          label="Microphone"
          device={settings.device}
          select={(device) => update({ device })}
        />
        <Language english={settings.english} change={(english) => update({ english })} />
        {settings.english &&
          toggle(
            "captions",
            "Live transcript",
            "Show a draft of your words while you speak. Requires the English model.",
          )}
      </section>
      {settings.english ? <EnglishModel /> : <EnglishDownloadNotice />}
      <section>
        <h2 id="practice" tabIndex={-1}>
          {pages.practice}
        </h2>
        {settings.english &&
          toggle(
            "adaptive",
            "Respond to my answer",
            "Use the wording of your answer for a follow-up when possible. Turn off for prepared questions.",
          )}
        {toggle(
          "friendly",
          "Friendlier follow-ups",
          "Ask in a warmer tone without changing the difficulty.",
        )}
        {toggle("challenge", "Ask a harder follow-up")}
        <VoicePicker settings={settings} update={update} />
        {toggle(
          "narration",
          "Read prompts aloud automatically",
          "Hear each prompt as you go. For text you write, choose Read aloud.",
        )}
        <label className="setting">
          Reading speed
          <select value={settings.rate} onChange={(e) => update({ rate: Number(e.target.value) })}>
            <option value="0.8">Slower</option>
            <option value="1">Normal</option>
            <option value="1.2">Faster</option>
          </select>
        </label>
      </section>
      <section>
        <div className="bar">
          <h2 id="dictation" tabIndex={-1}>
            Dictation
          </h2>
          <button type="button" className="secondary" onClick={dictate}>
            Try dictation
          </button>
        </div>
        <DictationSettings settings={settings} update={update} shortcut={shortcut} />
      </section>
      <section>
        <h2 id="privacy" tabIndex={-1}>
          Privacy
        </h2>
        {toggle(
          "history",
          "Offer to save a summary",
          "Audio, transcripts and notes always need your permission.",
        )}
      </section>
      <section>
        <h2 id="openai" tabIndex={-1}>
          OpenAI
        </h2>
        <OpenAISettings
          enabled={settings.provider}
          english={settings.english}
          onChange={(provider) => update({ provider })}
        />
      </section>
      <Updates />
    </div>
  );
}
