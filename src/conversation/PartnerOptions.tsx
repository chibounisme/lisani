import { useId } from "react";
import { format } from "../i18n/format";
import { recordKeys } from "../platform";
import { SettingSwitch } from "../ui/SettingSwitch";
import { VoicePicker } from "../ui/VoicePicker";
import { ProviderLink } from "./ProviderLink";
import {
  languages,
  levels,
  models,
  modes,
  names,
  type Partner,
  readPartner,
  usesText,
  voices,
} from "./partners";
import { TestVoice } from "./TestVoice";
import type { PartnerSetup } from "./usePartnerSetup";

export function Choice<T extends string | number>({
  label,
  detail,
  options,
  current,
  change,
  name = String,
}: {
  label: string;
  detail?: string;
  options: readonly T[];
  current: T;
  change: (option: T) => void;
  name?: (option: T) => string;
}) {
  const hint = useId();
  return (
    <label className="setting">
      <span>
        {label}
        {detail && (
          <span className="sub" id={hint}>
            {detail}
          </span>
        )}
      </span>
      <select
        aria-label={label}
        aria-describedby={detail ? hint : undefined}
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
function turnHint(p: Partner, text: boolean) {
  if (p.mode === "hold") return `Hold ${recordKeys} to speak. Release to finish.`;
  if (p.mode === "natural")
    return `Your turn ends after ${format.count(p.patience)} seconds of silence. Choose Keep talking to wait longer.`;
  return text ? "Review your words before sending." : "Done speaking sends your reply.";
}

export function ModelChoice({ partner }: { partner: PartnerSetup }) {
  const { settings, update, provider, setup } = partner;
  if (provider === "off" || !setup) return null;
  if (models[provider].length === 1) {
    return (
      <div className="setting">
        <span>Conversation model</span>
        <bdi>{names[setup.model]}</bdi>
      </div>
    );
  }
  return (
    <Choice
      label="Conversation model"
      current={setup.model}
      options={models[provider]}
      name={(model) => names[model]}
      change={(model) =>
        update({ partner: readPartner({ ...settings.partner, [provider]: model }) })
      }
    />
  );
}

type Props = { partner: PartnerSetup; mode: "conversation" | "scene" | "active" };

export function PartnerOptions({ partner, mode }: Props) {
  const { settings, update, provider, setup } = partner;
  const canTest = partner.ready && mode !== "active";
  const showUsage = partner.connected && mode !== "conversation";
  const p = settings.partner;
  const text = !!setup && usesText(setup.model);
  function set(patch: Partial<Partner>) {
    update({ partner: readPartner({ ...p, ...patch }) });
  }
  return (
    <>
      {mode !== "conversation" && provider !== "off" && models[provider].length > 1 && (
        <ModelChoice partner={partner} />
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
          {provider !== "off" &&
            (provider === "openai" ? (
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
            ))}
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
        detail={`${turnHint(p, text)} Two minutes per turn.`}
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

      <SettingSwitch
        label="Show review when I finish"
        checked={p.review}
        onChange={(review) => set({ review })}
      />
      {provider !== "off" && setup && (canTest || showUsage) && (
        <div className="actions partner-actions">
          {canTest && (
            <TestVoice
              key={JSON.stringify([setup, settings.voice])}
              setup={setup}
              provider={provider}
              voice={settings.voice}
            />
          )}
          {showUsage && <ProviderLink page={`${provider}Usage`}>View usage</ProviderLink>}
        </div>
      )}
    </>
  );
}
