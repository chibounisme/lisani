import { type ReactNode, useId } from "react";
import { partnerMessages } from "../i18n/Partner";
import { useI18n } from "../i18n/useI18n";
import { recordKeys } from "../platform";
import { SettingSwitch } from "../ui/SettingSwitch";
import { modes, waits } from "../ui/turn";
import { VoicePicker } from "../ui/VoicePicker";
import { ProviderLink } from "./ProviderLink";
import { languages, levels, speeds, usesTranscript, voices } from "./partners";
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
  detail?: ReactNode;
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

type Props = { partner: PartnerSetup; mode: "conversation" | "scene"; canTest?: boolean };

export function PartnerOptions({ partner, mode, canTest = true }: Props) {
  const { language, languageName, difficultyName, format, turnModes } = useI18n();
  const copy = partnerMessages[language];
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
            label={copy.language}
            options={languages}
            name={languageName}
            current={p.language}
            change={(language) => set({ language })}
          />
          <Choice
            label={copy.voice}
            options={voices}
            current={p.openaiVoice}
            change={(openaiVoice) => set({ openaiVoice })}
            name={title}
          />
        </>
      )}
      <Choice
        label={copy.speed}
        options={speeds}
        current={p.speed}
        change={(speed) => set({ speed })}
        name={(speed) => (speed === 1 ? copy.normal : speed < 1 ? copy.slower : copy.faster)}
      />
      <Choice
        label={copy.difficulty}
        options={levels}
        current={p.difficulty}
        change={(difficulty) => set({ difficulty })}
        name={difficultyName}
      />
      <Choice
        label={copy.turns}
        detail={p.mode === "hold" ? copy.hold(recordKeys) : undefined}
        options={modes}
        current={p.mode}
        change={(mode) => set({ mode })}
        name={(mode) => turnModes[mode]}
      />
      {p.mode === "natural" && (
        <Choice
          label={copy.wait}
          options={waits}
          current={p.patience}
          change={(patience) => set({ patience })}
          name={(n) => copy.seconds(format.count(n))}
        />
      )}

      <SettingSwitch
        label={copy.review}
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
          {showUsage && <ProviderLink page="openaiUsage">{copy.usage}</ProviderLink>}
        </div>
      )}
    </>
  );
}
