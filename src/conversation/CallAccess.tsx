import { useEffect, useRef, useState } from "react";
import { callMessages } from "../i18n/conversation";
import { recording } from "../i18n/Recording";
import { useI18n } from "../i18n/useI18n";
import { useOpenAIKey } from "../openai/Access";
import { Button } from "../ui/Button";
import { Dialog } from "../ui/Dialog";
import { MicrophoneSetup, useMicrophoneSetup } from "../ui/MicrophoneSetup";
import type { KeyStep } from "../ui/SavedKeys";
import type { Setup } from "./api";
import { PartnerPicker } from "./PartnerSettings";
import { type Selection, usePartnerSetup } from "./usePartnerSetup";

type Props = {
  settings: Selection;
  device: string | null;
  selectDevice: (device: string | null) => void;
  paused: boolean;
  cancel: () => void;
  start: (setup: Setup, selection: Selection) => void;
};

type Panel = "connect" | "settings" | "microphone" | "offline";

// Only the explicit Start action mounts this gate. Resolving a missing permission
// or key requires another confirmation, even when focus returns from macOS.
export function CallAccess({ settings, device, selectDevice, paused, cancel, start }: Props) {
  const { language, actions } = useI18n();
  const copy = callMessages[language];
  const partner = usePartnerSetup(settings);
  const { busy, pending } = useOpenAIKey();
  const [panel, open] = useState<Panel>();
  const [step, show] = useState<KeyStep>(null);
  const access = useMicrophoneSetup(device, partner.ready);
  const started = useRef(false);
  const locked = pending === "add" || pending === "replace";

  useEffect(() => {
    if (paused || panel || started.current) return;
    if (!partner.online) return open("offline");
    if (busy) return;
    if (!partner.ready || !partner.setup) return open("connect");
    if (access.checking) return;
    if (!access.ready) return open("microphone");
    started.current = true;
    start(partner.setup, partner.selection);
  }, [access.checking, access.ready, busy, panel, partner, paused, start]);

  if (panel === "microphone") {
    return (
      <Dialog title={copy.setupMic} onClose={cancel}>
        <MicrophoneSetup
          access={access}
          select={selectDevice}
          onContinue={() => open(undefined)}
          onCancel={cancel}
        />
      </Dialog>
    );
  }
  if (panel === "settings") {
    return (
      <Dialog title={copy.ai} locked={locked} onClose={cancel}>
        <div className="settings call-options">
          <PartnerPicker partner={partner} keys={{ step, show }} />
        </div>
        {!locked && (
          <div className="actions">
            <Button onClick={cancel}>{actions.cancel}</Button>
            <Button variant="primary" disabled={!partner.ready} onClick={() => open(undefined)}>
              {copy.start}
            </Button>
          </div>
        )}
      </Dialog>
    );
  }
  if (panel === "connect") {
    return (
      <Dialog title={copy.connect} onClose={cancel}>
        <p>{partner.setup ? copy.connectDetail : copy.enableDetail}</p>
        <div className="actions">
          <Button onClick={cancel}>{actions.cancel}</Button>
          <Button variant="primary" onClick={() => open("settings")}>
            {copy.openSettings}
          </Button>
        </div>
      </Dialog>
    );
  }
  return (
    <main className="focus">
      <p role="status">{panel === "offline" ? copy.reconnectStart : recording[language].opening}</p>
      <div className="actions">
        <Button onClick={cancel}>{actions.cancel}</Button>
        {panel === "offline" && (
          <Button variant="primary" disabled={!partner.online} onClick={() => open(undefined)}>
            {copy.start}
          </Button>
        )}
      </div>
    </main>
  );
}
