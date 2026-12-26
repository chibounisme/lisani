import { partnerMessages } from "../i18n/Partner";
import { useI18n } from "../i18n/useI18n";
import { languages } from "./partners";
import { TestVoice } from "./TestVoice";
import type { PartnerSetup } from "./usePartnerSetup";

function Choice<T extends string>({
  label,
  options,
  current,
  change,
  name,
}: {
  label: string;
  options: readonly T[];
  current: T;
  change: (option: T) => void;
  name: (option: T) => string;
}) {
  return (
    <label className="setting">
      {label}
      <select
        aria-label={label}
        value={current}
        onChange={(event) => {
          const value = options.find((item) => item === event.target.value);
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

type Props = { partner: PartnerSetup; canTest?: boolean };

export function PartnerOptions({ partner, canTest = true }: Props) {
  const { language, languageName } = useI18n();
  const copy = partnerMessages[language];
  const { selection, setPartner: set, setup } = partner;
  const testVoice = partner.ready && canTest;
  const p = selection.partner;
  return (
    <>
      <div className="settings-group surface">
        <Choice
          label={copy.language}
          options={languages}
          name={languageName}
          current={p.language}
          change={(language) => set({ language })}
        />
        <Choice
          label={copy.voice}
          options={partner.provider.voices}
          current={p.openaiVoice}
          change={(openaiVoice) => set({ openaiVoice })}
          name={title}
        />
      </div>
      {setup && testVoice && (
        <div className="actions justify-end">
          <TestVoice
            key={JSON.stringify(setup)}
            setup={setup}
            onRejected={partner.access.handleRejection}
          />
        </div>
      )}
    </>
  );
}
