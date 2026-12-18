import { ChevronDown } from "lucide-react";
import { useId, useState } from "react";
import { useKeys } from "../openai/Access";
import { EnglishModel } from "../settings/EnglishModel";
import { ProviderKey } from "../ui/ProviderKey";
import { SavedKeys } from "../ui/SavedKeys";
import { SegmentedControl } from "../ui/SegmentedControl";
import { Choice, ModelChoice, PartnerOptions } from "./PartnerOptions";
import { ProviderLink } from "./ProviderLink";
import { names, type Options, providers, sharing, usesText } from "./partners";
import { type PartnerSetup, usePartnerSetup } from "./usePartnerSetup";

const choices = ["openai", "gemini", "openrouter"] as const;

type SettingsProps = Options & { section: "providers" | "conversation" };

export function PartnerSettings({ section, ...props }: SettingsProps) {
  const partner = usePartnerSetup(props);
  const { keys } = useKeys();
  if (section === "conversation") {
    return (
      <div className="settings-group">
        <PartnerOptions partner={partner} mode="conversation" />
      </div>
    );
  }
  const status = partner.provider === "off" ? undefined : keys[partner.provider].status;
  return (
    <>
      <div className="partner-settings">
        <div className="settings-group">
          <Choice
            label="Conversation partner"
            detail={
              partner.provider === "off"
                ? "Choose a partner and add your API key. Usage may cost money."
                : undefined
            }
            options={["off", ...choices] as const}
            current={partner.provider}
            change={partner.choose}
            name={(p) => (p === "off" ? "Choose a partner" : providers[p])}
          />
          <ModelChoice partner={partner} />
        </div>
        <ProviderSettings partner={partner} key={partner.provider} mode="providers" />
      </div>
      {(!status || status.state === "missing") && <SavedKeys key={partner.provider} />}
    </>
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
      <ProviderSettings
        partner={partner}
        mode={active ? "active" : "scene"}
        key={partner.provider}
      />
    </div>
  );
}

type ProviderProps = { partner: PartnerSetup; mode: "providers" | "scene" | "active" };

function ProviderSettings({ partner, mode }: ProviderProps) {
  const [expanded, expand] = useState(false);
  const id = useId();
  const { provider, setup, connected } = partner;
  if (provider === "off" || !setup)
    return mode === "providers" ? null : (
      <p className="hint">Choose a partner and add your API key. Usage may cost money.</p>
    );
  const { model } = setup;
  const text = usesText(model);
  const notice = sharing(model);
  return (
    <div className="settings-group">
      {provider === "gemini" && <GeminiConsent partner={partner} />}
      <ProviderKey provider={provider} />
      {mode !== "providers" && (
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
              <PartnerOptions partner={partner} mode={mode} />
            </div>
          )}
        </div>
      )}
      {text && <EnglishModel compact />}
      {notice && (
        <p className="hint">
          {notice} {provider === "openrouter" && "Uses OpenRouter credits."}
        </p>
      )}
      {mode === "providers" && connected && (
        <ProviderLink page={`${provider}Usage`}>View usage</ProviderLink>
      )}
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
