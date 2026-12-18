import { useId } from "react";
import { format } from "../i18n/format";
import { recordKeys } from "../platform";
import { SettingSwitch } from "../ui/SettingSwitch";
import { VoicePicker } from "../ui/VoicePicker";
import { ProviderLink } from "./ProviderLink";
import { languages, levels, modes, type Partner, usesTranscript, voices } from "./partners";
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
function turnHint(p: Partner) {
  if (p.mode === "hold") return `Hold ${recordKeys} to speak. Release to finish.`;
  if (p.mode === "natural")
    return `Your turn ends after ${format.count(p.patience)} seconds of silence. Choose Keep talking to wait longer.`;
  return "Take your time. Your turn ends when you choose Done speaking.";
}

type Props = { partner: PartnerSetup; mode: "conversation" | "scene"; canTest?: boolean };

export function PartnerOptions({ partner, mode, canTest = true }: Props) {
  const { selection, update, setPartner: set, setup } = partner;
  const testVoice = partner.ready && canTest;
  const showUsage = partner.connected && mode !== "conversation";
  const p = selection.partner;
  return (
    <>
      {usesTranscript(p.openai) ? (
        <VoicePicker settings={{ voice: selection.voice, rate: p.speed }} update={update} />
      ) : (
        <>
          <Choice
            label="Partner language"
            options={languages}
            current={p.language}
            change={(language) => set({ language })}
          />
          <Choice
            label="Partner voice"
            options={voices}
            current={p.openaiVoice}
            change={(openaiVoice) => set({ openaiVoice })}
            name={title}
          />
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
        detail={`${turnHint(p)} Two minutes per turn.`}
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
      {setup && (testVoice || showUsage) && (
        <div className="actions partner-actions">
          {testVoice && (
            <TestVoice
              key={JSON.stringify([setup, selection.voice])}
              setup={setup}
              voice={selection.voice}
            />
          )}
          {showUsage && <ProviderLink page="openaiUsage">View usage</ProviderLink>}
        </div>
      )}
    </>
  );
}
