import { ChevronDown } from "lucide-react";
import { useId, useState } from "react";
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
  return (
    <div className="partner-settings">
      {mode !== "active" && (
        <SettingSwitch
          label="Use OpenAI"
          detail={
            partner.setup
              ? undefined
              : "Conversations need an OpenAI API key. Usage may cost money."
          }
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
  const { model } = setup;
  const transcript = usesTranscript(model);
  return (
    <div className="settings-group">
      <div className="model-choice">
        <Choice
          label="Conversation model"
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
      <p className="hint">
        {transcript
          ? "OpenAI receives your scene and your approved transcript. Audio stays on this device. Speak in English and check the transcript before sending."
          : "OpenAI receives your scene and submitted recordings."}
      </p>
      {mode === "providers" && partner.connected && (
        <ProviderLink page="openaiUsage">View usage</ProviderLink>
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
  language: string;
  canTest: boolean;
}) {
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
        <ChevronDown /> Voice and practice · <bdi>{language}</bdi>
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
  if (speech.status === "ready") return null;
  return (
    <div className="permission">
      {!speech.status ? (
        "Checking speech recognition…"
      ) : speech.status === "permission" ? (
        <button className="link" type="button" onClick={speech.request}>
          Allow English speech recognition
        </button>
      ) : speech.status === "denied" ? (
        "Allow speech recognition in System Settings or choose a voice model."
      ) : (
        "This model needs on-device English speech recognition. Choose a voice model."
      )}
    </div>
  );
}
