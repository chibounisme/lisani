import { format } from "../i18n/format";
import { recordKeys } from "../platform";
import { VoicePicker } from "../ui/VoicePicker";
import { ProviderLink } from "./ProviderLink";
import {
  languages,
  levels,
  modes,
  type Options,
  type Partner,
  type Provider,
  readPartner,
  speakers,
  voices,
} from "./partners";

export function Choice<T extends string | number>({
  label,
  options,
  current,
  change,
  name = String,
}: {
  label: string;
  options: readonly T[];
  current: T;
  change: (option: T) => void;
  name?: (option: T) => string;
}) {
  return (
    <label className="setting">
      {label}
      <select
        aria-label={label}
        value={current}
        onChange={(event) => {
          const value = options.find((item) => String(item) === event.target.value);
          if (value !== undefined) change(value);
        }}
      >
        {options.map((option) => (
          <option key={option} value={option}>
            {name(option)}
          </option>
        ))}
      </select>
    </label>
  );
}

function title(s: string) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

const turns = { manual: "Take your time", natural: "Natural conversation", hold: "Hold to talk" };
const speech = {
  system: "Installed English voice",
  kokoro: "Kokoro · Local server",
  pocket: "Pocket TTS · Local server",
};

export function turnHint(p: Partner) {
  if (p.mode === "hold") return `Hold ${recordKeys} to speak. Release to finish.`;
  if (p.mode === "natural")
    return `Your turn ends after ${format.count(p.patience)} seconds of silence. Choose Keep talking to wait longer.`;
  return "Take your time. Your turn ends when you choose Done speaking.";
}

export function PartnerOptions({
  settings,
  update,
  provider,
  text,
}: Options & { provider: Provider; text: boolean }) {
  const p = settings.partner;
  function set(patch: Partial<Partner>) {
    update({ partner: readPartner({ ...p, ...patch }) });
  }
  return (
    <details className="partner-options">
      <summary>Voice and conversation</summary>
      {text ? (
        <>
          <Choice
            label="Reply voice"
            options={speakers}
            current={p.speaker}
            change={(speaker) => set({ speaker })}
            name={(s) => speech[s]}
          />
          {p.speaker === "system" ? (
            <VoicePicker settings={{ ...settings, rate: p.speed }} update={update} />
          ) : (
            <div className="setting">
              <p>
                Only the partner’s reply goes to your local service at{" "}
                <bdi>{p.speaker === "pocket" ? "127.0.0.1:8000" : "127.0.0.1:8880"}</bdi>. Bind the
                service to this computer.
                {p.speaker === "kokoro" && (
                  <>
                    {" "}
                    Set <code>API_LOG_LEVEL=WARNING</code> to keep replies out of debug logs.
                  </>
                )}
              </p>
              <ProviderLink page={p.speaker}>Server setup</ProviderLink>
            </div>
          )}
        </>
      ) : provider === "openai" || provider === "gemini" ? (
        <>
          <Choice
            label="Partner language"
            options={languages}
            current={p.language}
            change={(language) => set({ language })}
          />
          {provider === "openai" ? (
            <Choice
              label="Partner voice"
              options={voices.openai}
              current={p.openaiVoice}
              change={(openaiVoice) => set({ openaiVoice })}
              name={title}
            />
          ) : (
            <Choice
              label="Partner voice"
              options={voices.gemini}
              current={p.geminiVoice}
              change={(geminiVoice) => set({ geminiVoice })}
            />
          )}
        </>
      ) : (
        <p className="hint">LFM3 uses its built-in English voice.</p>
      )}
      {(!text || p.speaker !== "pocket") && (
        <Choice
          label="Speaking speed"
          options={[0.8, 1, 1.2] as const}
          current={p.speed}
          change={(speed) => set({ speed })}
          name={(speed) => (speed === 1 ? "Normal" : speed < 1 ? "Slower" : "Faster")}
        />
      )}
      <Choice
        label="Difficulty"
        options={levels}
        current={p.difficulty}
        change={(difficulty) => set({ difficulty })}
        name={title}
      />
      <Choice
        label="Turn-taking"
        options={modes}
        current={p.mode}
        change={(mode) => set({ mode })}
        name={(mode) => turns[mode]}
      />
      {p.mode === "natural" && (
        <Choice
          label="Wait after speech"
          options={[3, 6, 10] as const}
          current={p.patience}
          change={(patience) => set({ patience })}
          name={(n) => `${format.count(n)} seconds`}
        />
      )}
      <p className="hint">{turnHint(p)}</p>
      <label className="setting">
        Show review when I finish
        <input
          type="checkbox"
          role="switch"
          checked={p.review}
          aria-checked={p.review}
          onChange={(event) => set({ review: event.target.checked })}
        />
      </label>
    </details>
  );
}
