import { useEffect, useState } from "react";
import { audio, explain, type Microphone } from "../desktop";
import { pages } from "../i18n/messages";
import type { Preferences } from "../preferences";
import { EnglishModel } from "./EnglishModel";
import { Updates } from "./Updates";

type Props = { settings: Preferences; update: (patch: Partial<Preferences>) => void };
type SwitchName =
  | "provider"
  | "adaptive"
  | "english"
  | "narration"
  | "friendly"
  | "challenge"
  | "history"
  | "largeText";
export function Settings({ settings, update }: Props) {
  const [inputs, devices] = useState<Microphone[]>([]);
  const [error, report] = useState("");
  useEffect(() => {
    let current = true;
    audio
      .inputs()
      .then((list) => {
        if (current) devices(list);
      })
      .catch((e) => {
        if (current) report(explain(e));
      });
    return () => {
      current = false;
    };
  }, []);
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
      <h1>{pages.settings}</h1>
      <section>
        <h2>{pages.practice}</h2>
        <label className="setting">
          Microphone
          <select
            value={settings.device ?? ""}
            onChange={(event) => update({ device: event.target.value || null })}
          >
            <option value="">System default</option>
            {settings.device && !inputs.some((i) => i.id === settings.device) && (
              <option value={settings.device}>Disconnected input</option>
            )}
            {inputs.map((i) => (
              <option key={i.id} value={i.id}>
                {i.name}
              </option>
            ))}
          </select>
        </label>
        {error && <p role="alert">{error}</p>}
        {toggle(
          "english",
          "English feedback",
          "Turn off for speech timing and replay in any language.",
        )}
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
        {toggle(
          "narration",
          "Read prompts aloud automatically",
          "Uses an English voice installed on your device.",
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
      <EnglishModel />
      <section>
        <h2>Appearance</h2>
        <label className="setting">
          Theme
          <select
            value={settings.theme}
            onChange={(e) => update({ theme: e.target.value as Preferences["theme"] })}
          >
            <option value="system">System</option>
            <option value="light">Light</option>
            <option value="dark">Dark</option>
          </select>
        </label>
        {toggle("largeText", "Larger text")}
      </section>
      <section>
        <h2>Privacy</h2>
        {toggle(
          "history",
          "Offer to save a summary",
          "Audio, transcripts and notes always need your permission.",
        )}
      </section>
      <section>
        <h2>Optional transcription</h2>
        {toggle(
          "provider",
          "Offer OpenAI transcription",
          "Preview the recording and cost before every send. Requires your own paid API access.",
        )}
        {settings.provider && (
          <p className="hint">
            Start the private helper with <code>npm run provider</code> from the Lisani folder.
            Enter your key in Terminal. With English feedback on, choose{" "}
            <strong>Compare with OpenAI</strong> after a recording.
          </p>
        )}
      </section>
      <Updates />
    </div>
  );
}
