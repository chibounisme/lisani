import { ChevronDown } from "lucide-react";
import { useId, useState } from "react";
import { EnglishModel } from "../settings/EnglishModel";
import { ProviderKey } from "../ui/ProviderKey";
import { SegmentedControl } from "../ui/SegmentedControl";
import { Choice, PartnerOptions, turnHint } from "./PartnerOptions";
import { ProviderLink } from "./ProviderLink";
import { names, type Options, providers, sharing, usesText } from "./partners";
import { TestVoice } from "./TestVoice";
import { type PartnerSetup, usePartnerSetup } from "./usePartnerSetup";

const choices = ["openai", "gemini", "openrouter"] as const;

export function PartnerSettings(props: Options) {
  const partner = usePartnerSetup(props);
  return (
    <div className="partner-settings">
      <div className="settings-group">
        <Choice
          label="Conversation partner"
          options={["off", ...choices] as const}
          current={partner.provider}
          change={partner.choose}
          name={(p) => (p === "off" ? "Choose a partner" : providers[p])}
        />
      </div>
      <ProviderSettings partner={partner} key={partner.provider} />
    </div>
  );
}

export function PartnerPicker({
  partner,
  active = false,
}: {
  partner: PartnerSetup;
  active?: boolean;
}) {
  return (
    <div className="partner-settings">
      <SegmentedControl
        label="Provider"
        options={choices.map((id) => ({ id, label: providers[id] }))}
        value={partner.provider}
        onSelect={(id) => partner.choose(id === partner.provider ? "off" : id)}
      />
      <ProviderSettings partner={partner} active={active} key={partner.provider} />
    </div>
  );
}

function ProviderSettings({ partner, active }: { partner: PartnerSetup; active?: boolean }) {
  const [expanded, expand] = useState(false);
  const id = useId();
  const { settings, update, provider, setup, ready, connected } = partner;
  if (provider === "off" || !setup)
    return <p className="hint">Choose a partner and add your API key. Usage may cost money.</p>;
  const { model } = setup;
  const text = usesText(model);
  const notice = sharing(model);
  const p = settings.partner;
  return (
    <div className="settings-group">
      {provider === "gemini" && <GeminiConsent partner={partner} />}
      <ProviderKey provider={provider} />
      <div className="partner-options">
        <button
          type="button"
          className="details-toggle w-full justify-start py-2.5 font-medium text-accent"
          aria-label={`Model and voice · ${names[model]} · ${setup.language}`}
          aria-expanded={expanded}
          aria-controls={expanded ? id : undefined}
          onClick={() => expand(!expanded)}
        >
          <ChevronDown /> <bdi>{names[model]}</bdi> · <bdi>{setup.language}</bdi>
        </button>
        {expanded && (
          <div id={id}>
            <PartnerOptions settings={settings} update={update} provider={provider} model={model} />
            {connected && (
              <div className="actions partner-actions">
                {ready && !active && (
                  <TestVoice
                    key={JSON.stringify([setup, settings.voice])}
                    setup={setup}
                    provider={provider}
                    voice={settings.voice}
                  />
                )}
                <ProviderLink page={`${provider}Usage`}>View usage</ProviderLink>
              </div>
            )}
          </div>
        )}
      </div>
      {text && <EnglishModel compact />}
      {notice && (
        <p className="hint">
          {notice} {provider === "openrouter" && "Uses OpenRouter credits."}
        </p>
      )}
      <p className="hint">
        {p.mode === "manual"
          ? text
            ? "Review your words before sending."
            : "Done speaking sends your reply."
          : turnHint(p)}{" "}
        Two minutes per turn.
      </p>
    </div>
  );
}

export function GeminiConsent({ partner }: { partner: PartnerSetup }) {
  const { setup, agree } = partner;
  if (!setup) return null;
  return (
    <>
      <p className="hint">
        Google limits Gemini to professional or business use. Use a paid project and avoid personal
        details.
        <ProviderLink page="geminiTerms">Google’s terms</ProviderLink>
      </p>
      <label className="check">
        <input
          type="checkbox"
          checked={setup.professional}
          onChange={(event) => agree(event.target.checked)}
        />
        I’m 18 or older and using a paid project for work in an eligible region.
      </label>
    </>
  );
}
