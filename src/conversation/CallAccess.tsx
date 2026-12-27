import { useEffect, useRef, useState } from "react";
import { callMessages } from "../i18n/conversation";
import { recording } from "../i18n/setup";
import { useI18n } from "../i18n/useI18n";
import { Button } from "../ui/Button";
import { Dialog } from "../ui/Dialog";
import { MicrophoneSetup, useMicrophoneSetup } from "../ui/MicrophoneSetup";
import { useEscape } from "../ui/useEscape";
import { useForeground } from "../ui/useForeground";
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

type Panel = "connect" | "input" | "offline";

// Start already requested this call. A permission sheet can return before window focus.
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
  const foreground = useForeground();
  const access = useMicrophoneSetup(device, partner.ready, foreground);
  const started = useRef(false);
  useEscape(!paused && !locked, cancel);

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
    if (!access.allowed) {
      if (access.status === "prompt" && foreground) access.request();
      return;
    }
    // Plugging in a missing device later must not initiate a paid call by itself.
    if (!access.ready) return open("input");
    if (!foreground) return;
    started.current = true;
    start(partner.setup, partner.selection);
  }, [access, busy, foreground, panel, partner, paused, start]);

  const blocked = !access.checking && !access.allowed && access.status !== "prompt";
  if (panel === "input" || (!paused && !panel && partner.ready && blocked)) {
    return (
      <Dialog title={copy.setupMic} onClose={cancel}>
        <MicrophoneSetup
          access={access}
          select={selectDevice}
          onStart={panel === "input" ? () => open(undefined) : undefined}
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
  const waiting = recording[language];
  return (
    <main className="focus">
      <p role="status">
        {panel === "offline"
          ? copy.reconnectStart
          : access.allowed
            ? waiting.opening
            : waiting.checkingAccess}
      </p>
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
