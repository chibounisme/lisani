import { ChevronDown } from "lucide-react";
import { useId, useState } from "react";
import { callMessages } from "../i18n/conversation";
import { partnerMessages } from "../i18n/Partner";
import { shell } from "../i18n/shell";
import { useI18n } from "../i18n/useI18n";
import { ProviderKey } from "../ui/ProviderKey";
import { type KeyPanel, SavedKeys } from "../ui/SavedKeys";
import { SettingSwitch } from "../ui/SettingSwitch";
import type { Setup } from "./api";
import { Choice, PartnerOptions } from "./PartnerOptions";
import { ProviderLink } from "./ProviderLink";
import { models, names, type Options, usesTranscript } from "./partners";
import { type PartnerSetup, usePartnerSetup } from "./usePartnerSetup";

type SettingsProps = Options & { section: "providers" | "conversation" };

export function PartnerSettings({ settings, update, section }: SettingsProps) {
  const partner = usePartnerSetup(settings, update);
  if (section === "conversation") {
    return (
      <div className="settings-group">
        <PartnerOptions partner={partner} mode="conversation" />
      </div>
    );
  }
  return (
    <>
      <PartnerPicker partner={partner} mode="providers" />
      {!partner.setup && <SavedKeys />}
    </>
  );
}

type PickerProps = {
  partner: PartnerSetup;
  mode: "providers" | "scene" | "active";
  keys?: KeyPanel;
};

export function PartnerPicker({ partner, mode, keys }: PickerProps) {
  const { language } = useI18n();
  const copy = partnerMessages[language];
  return (
    <div className="partner-settings">
      {mode !== "active" && (
        <SettingSwitch
          label={copy.useOpenAI}
          detail={partner.setup ? undefined : copy.needsKey}
          checked={!!partner.setup}
          onChange={(enabled) => {
            keys?.show(null);
            partner.setPartner({ provider: enabled ? "openai" : "off" });
          }}
        />
      )}
      {partner.setup && (
        <ModelSettings partner={partner} setup={partner.setup} mode={mode} keys={keys} />
      )}
    </div>
  );
}

function ModelSettings({ partner, setup, mode, keys }: PickerProps & { setup: Setup }) {
  const { language, sharing } = useI18n();
  const copy = partnerMessages[language];
  const { model } = setup;
  const transcript = usesTranscript(model);
  return (
    <div className="settings-group">
      <div className="model-choice">
        <Choice
          label={copy.model}
          current={model}
          options={models}
          name={(id) => names[id]}
          change={(openai) => partner.setPartner({ openai })}
        />
      </div>
      <ProviderKey keys={keys} />
      {transcript && <SpeechPermission speech={partner.speech} />}
      {mode !== "providers" && (
        <SceneOptions
          partner={partner}
          language={setup.language}
          canTest={mode === "scene" && keys?.step !== "remove"}
        />
      )}
      <p className="hint">{transcript ? sharing.transcript : sharing.voice}</p>
      {mode === "providers" && partner.connected && (
        <ProviderLink page="openaiUsage">{copy.usage}</ProviderLink>
      )}
    </div>
  );
}

function SceneOptions({
  partner,
  language,
  canTest,
}: {
  partner: PartnerSetup;
  language: Setup["language"];
  canTest: boolean;
}) {
  const { language: locale, languageName } = useI18n();
  const [expanded, expand] = useState(false);
  const id = useId();
  return (
    <div className="partner-options">
      <button
        type="button"
        className="details-toggle w-full justify-start py-2.5 font-medium text-accent"
        aria-expanded={expanded}
        aria-controls={expanded ? id : undefined}
        onClick={() => expand(!expanded)}
      >
        <ChevronDown /> {partnerMessages[locale].options(languageName(language))}
      </button>
      {expanded && (
        <div id={id}>
          <PartnerOptions partner={partner} mode="scene" canTest={canTest} />
        </div>
      )}
    </div>
  );
}

export function SpeechPermission({ speech }: { speech: PartnerSetup["speech"] }) {
  const { language } = useI18n();
  const copy = partnerMessages[language];
  if (speech.status === "ready") return null;
  return (
    <div className="permission">
      {!speech.status ? (
        callMessages[language].checkingSpeech
      ) : speech.status === "permission" ? (
        <button className="link" type="button" onClick={speech.request}>
          {shell[language].allow}
        </button>
      ) : speech.status === "denied" ? (
        copy.denied
      ) : (
        copy.speechRequired
      )}
    </div>
  );
}
