import { EnglishModel } from "../settings/EnglishModel";
import { ProviderKey } from "../ui/ProviderKey";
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
      <div className="provider-choices">
        {choices.map((provider) => {
          const selected = partner.provider === provider;
          return (
            <button
              type="button"
              key={provider}
              aria-pressed={selected}
              onClick={() => partner.choose(selected ? "off" : provider)}
            >
              {providers[provider]}
            </button>
          );
        })}
      </div>
      <ProviderSettings partner={partner} active={active} key={partner.provider} />
    </div>
  );
}

function ProviderSettings({ partner, active }: { partner: PartnerSetup; active?: boolean }) {
  const { settings, update, provider, agree, setup, ready, connected } = partner;
  if (provider === "off" || !setup)
    return <p className="hint">Choose a partner and add your API key. Usage may cost money.</p>;
  const { model } = setup;
  const text = usesText(model);
  const notice = sharing(model);
  const p = settings.partner;
  return (
    <div className="settings-group">
      {provider === "gemini" && (
        <>
          <p className="hint">
            Google limits Gemini to professional or business use. Use a paid project and avoid
            personal details.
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
      )}
      <ProviderKey provider={provider} />
      <details className="partner-options">
        <summary aria-label={`Model and voice · ${names[model]} · ${setup.language}`}>
          <bdi>{names[model]}</bdi> · <bdi>{setup.language}</bdi>
        </summary>
        <PartnerOptions settings={settings} update={update} provider={provider} model={model} />
        {connected && (
          <div className="actions partner-actions">
            {ready && !active && (
              <TestVoice
                key={JSON.stringify(setup)}
                setup={setup}
                provider={provider}
                voice={settings.voice}
              />
            )}
            <ProviderLink page={`${provider}Usage`}>View usage</ProviderLink>
          </div>
        )}
      </details>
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
