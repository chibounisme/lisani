import { useState } from "react";
import { callMessages } from "../i18n/conversation";
import { partnerMessages } from "../i18n/Partner";
import { recording } from "../i18n/Recording";
import { useI18n } from "../i18n/useI18n";
import { useOpenAIKey } from "../openai/Access";
import { Button } from "../ui/Button";
import { Dialog } from "../ui/Dialog";
import { MicrophonePicker } from "../ui/MicrophonePicker";
import type { KeyStep } from "../ui/SavedKeys";
import { SettingSwitch } from "../ui/SettingSwitch";
import type { Setup } from "./api";
import { PartnerOptions } from "./PartnerOptions";
import { PartnerPicker } from "./PartnerSettings";
import type { Options } from "./partners";
import { usePartnerSetup } from "./usePartnerSetup";

type Props = Pick<Options, "settings"> & {
  setup: Setup;
  device: string | null;
  close: () => void;
  apply: (patch: Parameters<Options["update"]>[0], next?: Setup) => void;
};

export function CallSettings({ settings, setup, device, close, apply }: Props) {
  const { language, actions } = useI18n();
  const copy = callMessages[language];
  const [input, select] = useState(device);
  const [captions, change] = useState(settings.captions);
  const [provider, configure] = useState(false);
  const [step, show] = useState<KeyStep>(null);
  const { pending } = useOpenAIKey();
  const locked = pending === "add" || pending === "replace";
  const partner = usePartnerSetup(settings);
  const next = partner.setup;
  const restart =
    !next ||
    JSON.stringify(setup) !== JSON.stringify(next) ||
    settings.partner.mode !== partner.selection.partner.mode;

  function accept() {
    if (restart && (!partner.ready || !next)) return;
    apply({ ...partner.selection, captions, device: input }, restart && next ? next : undefined);
  }

  return (
    <Dialog title={provider ? copy.ai : copy.settings} locked={locked} onClose={close}>
      <div className="settings call-options">
        {provider ? (
          <PartnerPicker partner={partner} keys={{ step, show }} />
        ) : (
          <>
            <div className="settings-group surface">
              <MicrophonePicker
                label={recording[language].microphone}
                device={input}
                select={select}
              />
              <SettingSwitch label={copy.captions} checked={captions} onChange={change} />
            </div>
            <PartnerOptions partner={partner} canTest={false} />
            <Button variant="link" onClick={() => configure(true)}>
              {copy.ai}
            </Button>
          </>
        )}
      </div>
      {restart && !provider && <p className="hint">{copy.restartDetail}</p>}
      {!locked && (
        <div className="actions">
          <Button onClick={close}>{actions.cancel}</Button>
          {provider ? (
            <Button variant="primary" onClick={() => configure(false)}>
              {copy.back}
            </Button>
          ) : (
            <Button variant="primary" disabled={restart && !partner.ready} onClick={accept}>
              {restart ? copy.restart : partnerMessages[language].done}
            </Button>
          )}
        </div>
      )}
    </Dialog>
  );
}
