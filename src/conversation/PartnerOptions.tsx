import { format } from "../i18n/format";
import { recordKeys } from "../platform";
import { VoicePicker } from "../ui/VoicePicker";
import {
  languages,
  levels,
  type Model,
  models,
  modes,
  names,
  type Options,
  type Partner,
  type Provider,
  readPartner,
  usesText,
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
  model,
}: Options & { provider: Provider; model: Model }) {
  const text = usesText(model);
  const p = settings.partner;
  function set(patch: Partial<Partner>) {
    update({ partner: readPartner({ ...p, ...patch }) });
  }
  return (
    <>
      {models[provider].length > 1 && (
        <Choice
          label="Conversation model"
          current={model}
          options={models[provider]}
          name={(m) => names[m]}
          change={(next) => set({ [provider]: next })}
        />
      )}
      {text ? (
        <VoicePicker settings={{ voice: settings.voice, rate: p.speed }} update={update} />
      ) : (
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
      )}
      <Choice
        label="Speaking speed"
        options={[0.8, 1, 1.2] as const}
        current={p.speed}
        change={(speed) => set({ speed })}
        name={(speed) => (speed === 1 ? "Normal" : speed < 1 ? "Slower" : "Faster")}
      />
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
    </>
  );
}
