import { ArrowRight } from "lucide-react";
import { useState } from "react";
import { EnglishModel } from "../settings/EnglishModel";
import { Dialog } from "../ui/Dialog";
import { englishVoices } from "../ui/voices";
import type { Setup } from "./api";
import { LocalVoice } from "./LocalVoice";
import { Choice, PartnerOptions, turnHint } from "./PartnerOptions";
import { ProviderKey, useProviderKey } from "./ProviderKey";
import { ProviderLink } from "./ProviderLink";
import {
  modelFor,
  models,
  names,
  type Options,
  type Provider,
  providers,
  readPartner,
  setupFor,
  sharing,
  usesText,
} from "./partners";
import { TestVoice } from "./TestVoice";
import { useLocalVoice } from "./useLocalVoice";

type Props = Options & {
  welcome?: boolean;
  disabled?: boolean;
  start?: (setup: Setup, readAloud?: boolean) => void;
};

export function PartnerSettings(props: Props) {
  const { settings, update, welcome, start } = props;
  const { provider } = settings.partner;
  const choices = ["openai", "local", "gemini", "openrouter"] as const;
  return (
    <div className="partner-settings">
      <div className="settings-group">
        <Choice
          label="Conversation partner"
          options={start && provider !== "off" ? choices : ([...choices, "off"] as const)}
          current={provider}
          change={(next) => update({ partner: { ...settings.partner, provider: next } })}
          name={(p) =>
            p === "off" ? (welcome ? "Set up later" : "Practise on my own") : providers[p]
          }
        />
        {provider === "off" && (
          <p className="hint">
            Choose a voice model for two-way practice. You can change this before each conversation.
          </p>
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
  welcome,
  disabled,
  start,
}: Props & { provider: Provider }) {
  const p = settings.partner;
  const model = modelFor(p, provider);
  const text = usesText(model);
  const access = useProviderKey(provider, { settings, update });
  const local = useLocalVoice(model === "lfm3-audio-2b");
  const [professional, agree] = useState(false);
  const [missingVoice, ask] = useState(false);
  const connected = !!access.status && access.status.storage !== "none";
  const ready =
    provider === "local"
      ? model !== "lfm3-audio-2b" || (local.info?.status === "installed" && local.phase === "idle")
      : connected && !access.busy && (provider !== "gemini" || professional);
  const setup = { ...setupFor(p, provider, access.status?.revision), professional };
  const key = provider !== "local" && <ProviderKey provider={provider} access={access} />;
  return (
    <>
      <div className="settings-group">
        <Choice
          label="Conversation model"
          current={model}
          options={models[provider]}
          name={(m) => names[m]}
          change={(next) => update({ partner: readPartner({ ...p, [provider]: next }) })}
        />
        <p className="hint">{sharing(model)}</p>
        {provider === "openai" && (
          <p className="hint">OpenAI bills API usage separately from ChatGPT.</p>
        )}
        {provider === "openrouter" && (
          <p className="hint">
            OpenRouter may charge your credits. If you linked a provider key, that provider may bill
            you separately.
          </p>
        )}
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
        {provider === "local" && text && (
          <>
            <p className="hint">
              Turn off cloud features and restart Ollama. Then run{" "}
              <bdi>
                <code>ollama pull {model}</code>
              </bdi>
              {model === "qwen2.5:1.5b"
                ? " (986 MB). This smaller model can miss corrections."
                : " (2.5 GB)."}
            </p>
            <div className="actions">
              <ProviderLink page="ollama">Get Ollama</ProviderLink>
              <ProviderLink page="ollamaPrivacy">How to turn off cloud features</ProviderLink>
            </div>
          </>
        )}
        {model === "lfm3-audio-2b" && <LocalVoice local={local} />}
        {provider !== "local" &&
          (start && connected ? (
            <details className="partner-key">
              <summary>Manage {providers[provider]} key</summary>
              {key}
            </details>
          ) : (
            key
          ))}
      </div>
      <div className="settings-group">
        {text && (
          <>
            <p className="hint">Check the English transcript before sending, or type your reply.</p>
            {!welcome && <EnglishModel compact />}
          </>
        )}
        <PartnerOptions settings={settings} update={update} provider={provider} text={text} />
        {start && <p className="hint">{turnHint(p)} Each recording can be up to two minutes.</p>}
        {(ready || provider !== "local") && (
          <div className="actions partner-actions">
            {ready && start && (
              <button
                type="button"
                className="primary"
                onClick={() => {
                  if (setup.voice === "system" && !englishVoices().length) ask(true);
                  else start(setup);
                }}
                disabled={disabled}
              >
                Start conversation <ArrowRight />
              </button>
            )}
            {ready && !disabled && (
              <TestVoice
                key={JSON.stringify(setup)}
                setup={setup}
                provider={provider}
                voice={settings.voice}
              />
            )}
            {provider !== "local" && (
              <ProviderLink page={`${provider}Usage`}>View usage</ProviderLink>
            )}
          </div>
        )}
      </div>
      {missingVoice && start && (
        <Dialog title="Read the replies instead?" onClose={() => ask(false)}>
          <p>
            No offline English voice found. Choose a different reply voice under Voice and
            conversation or continue without spoken replies.
            {provider !== "local" && " Your provider may charge for text."}
          </p>
          <div className="actions">
            <button type="button" className="secondary" onClick={() => ask(false)}>
              Cancel
            </button>
            <button type="button" className="primary" onClick={() => start(setup, false)}>
              Continue with text
            </button>
          </div>
        </Dialog>
      )}
    </>
  );
}
