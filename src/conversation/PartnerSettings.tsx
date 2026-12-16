import { ArrowRight } from "lucide-react";
import { useEffect, useState } from "react";
import { useKeys } from "../openai/Access";
import { EnglishModel } from "../settings/EnglishModel";
import { ProviderKey } from "../ui/ProviderKey";
import { useOnline } from "../ui/useOnline";
import type { Setup } from "./api";
import { Choice, PartnerOptions, turnHint } from "./PartnerOptions";
import { ProviderLink } from "./ProviderLink";
import {
  modelFor,
  names,
  type Options,
  type Provider,
  providers,
  setupFor,
  sharing,
  usesText,
} from "./partners";
import { TestVoice } from "./TestVoice";

type Props = Options & {
  disabled?: boolean;
  start?: (setup: Setup) => void;
};

export function PartnerSettings(props: Props) {
  const { settings, update, start } = props;
  const { provider } = settings.partner;
  const choices = ["openai", "gemini", "openrouter"] as const;
  return (
    <div className="partner-settings">
      <div className="settings-group">
        <Choice
          label="Conversation partner"
          options={start && provider !== "off" ? choices : (["off", ...choices] as const)}
          current={provider}
          change={(next) => update({ partner: { ...settings.partner, provider: next } })}
          name={(p) => (p === "off" ? "Choose a partner" : providers[p])}
        />
        {provider === "off" && (
          <p className="hint">Connect an API key to rehearse. Usage may cost money.</p>
        )}
      </div>
      {provider !== "off" && <ProviderSettings {...props} provider={provider} key={provider} />}
    </div>
  );
}

function ProviderSettings({
  provider,
  settings,
  update,
  disabled,
  start,
}: Props & { provider: Provider }) {
  const online = useOnline();
  const p = settings.partner;
  const model = modelFor(p, provider);
  const text = usesText(model);
  const configuring = !!start;
  const { keys, preview } = useKeys();
  const access = keys[provider];
  useEffect(() => {
    if (!configuring) return;
    preview(provider);
    return () => preview(null);
  }, [provider, preview, configuring]);
  const [professional, agree] = useState(false);
  const connected = access.status?.state === "ready";
  const ready = online && connected && !access.busy && (provider !== "gemini" || professional);
  const setup = { ...setupFor(p, provider, access.status?.revision), professional };
  const key = <ProviderKey provider={provider} />;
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
              checked={professional}
              onChange={(event) => agree(event.target.checked)}
            />
            I’m 18 or older and using a paid project for work in an eligible region.
          </label>
        </>
      )}
      {(!start || !connected) && key}
      <details className="partner-options">
        <summary aria-label={`Model and voice · ${names[model]} · ${setup.language}`}>
          <bdi>{names[model]}</bdi> · <bdi>{setup.language}</bdi>
        </summary>
        <PartnerOptions settings={settings} update={update} provider={provider} model={model} />
        {connected && (
          <div className="actions partner-actions">
            {ready && (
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
        {start && connected && key}
      </details>
      {text && <EnglishModel compact />}
      <p className="hint sharing">
        {sharing(model)} {provider === "openai" && "API charges are separate from ChatGPT."}
        {provider === "openrouter" && "Uses OpenRouter credits."}
      </p>
      {start && !online && <p role="status">Reconnect to start the conversation.</p>}
      {start && ready && (
        <div className="begin-conversation">
          <button
            type="button"
            className="primary"
            onClick={() => start(setup)}
            disabled={disabled}
          >
            Start conversation <ArrowRight />
          </button>
          <p className="hint">
            {p.mode === "manual"
              ? text
                ? "Review your words before sending."
                : "Done speaking sends your reply."
              : turnHint(p)}{" "}
            Two minutes per turn.
          </p>
        </div>
      )}
    </div>
  );
}
