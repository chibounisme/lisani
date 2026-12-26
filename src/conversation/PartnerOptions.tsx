import { useId } from "react";
import { partnerMessages } from "../i18n/Partner";
import { useI18n } from "../i18n/useI18n";
import { TestVoice } from "./TestVoice";
import type { PartnerSetup } from "./usePartnerSetup";

export function PartnerOptions({ partner }: { partner: PartnerSetup }) {
  const id = useId();
  const copy = partnerMessages[useI18n().language];
  const { provider, selection, setPartner, setup } = partner;
  return (
    <div className="setting">
      <label htmlFor={id}>{copy.voice}</label>
      <div className="voice-controls">
        <select
          id={id}
          value={selection.partner.openaiVoice}
          onChange={(event) => {
            const openaiVoice = provider.voices.find((voice) => voice === event.target.value);
            if (openaiVoice) setPartner({ openaiVoice });
          }}
        >
          {provider.voices.map((voice) => (
            <option key={voice} value={voice} dir="ltr">
              {voice.charAt(0).toUpperCase() + voice.slice(1)}
            </option>
          ))}
        </select>
        {setup && partner.ready && (
          <TestVoice
            key={JSON.stringify(setup)}
            setup={setup}
            onRejected={partner.access.handleRejection}
          />
        )}
      </div>
    </div>
  );
}
