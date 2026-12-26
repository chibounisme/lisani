import { useEffect, useRef, useState } from "react";
import { callMessages } from "../i18n/conversation";
import { recording } from "../i18n/Recording";
import { useI18n } from "../i18n/useI18n";
import { Button } from "../ui/Button";
import { Dialog } from "../ui/Dialog";
import { MicrophoneSetup, useMicrophoneSetup } from "../ui/MicrophoneSetup";
import type { Setup } from "./api";
import { ProviderConnection } from "./PartnerSettings";
import { type Selection, usePartnerSetup } from "./usePartnerSetup";

type Props = {
  title: string;
  settings: Selection;
  device: string | null;
  selectDevice: (device: string | null) => void;
  paused: boolean;
  cancel: () => void;
  start: (setup: Setup, selection: Selection) => void;
};

type Panel = "connect" | "microphone" | "offline";

// Only the explicit Start action mounts this gate. Resolving a missing permission
// or key requires another confirmation, even when focus returns from macOS.
export function CallAccess({
  title,
  settings,
  device,
  selectDevice,
  paused,
  cancel,
  start,
}: Props) {
  const { language, actions } = useI18n();
  const copy = callMessages[language];
  const partner = usePartnerSetup(settings);
  const { busy, locked } = partner.access;
  const [panel, open] = useState<Panel>();
  const access = useMicrophoneSetup(device, partner.ready);
  const started = useRef(false);

  useEffect(() => {
    if (paused || panel) return;
    if (!partner.online) return open("offline");
    if (busy) return;
    if (!partner.ready || !partner.setup) {
      // An immediate key rejection can return here before the gate unmounts.
      started.current = false;
      return open("connect");
    }
    if (started.current || access.checking) return;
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
  if (panel === "connect") {
    return (
      <Dialog
        title={partner.connected ? title : copy.connect(partner.provider.name)}
        locked={locked}
        onClose={cancel}
      >
        <ProviderConnection
          partner={partner}
          practice={{ cancel, paused, start: () => open(undefined) }}
        />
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
