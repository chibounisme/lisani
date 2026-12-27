import { ExternalLink, Mic } from "lucide-react";
import { useState } from "react";
import { audio } from "../desktop";
import { callMessages } from "../i18n/conversation";
import { errorValue } from "../i18n/errors";
import { recording } from "../i18n/setup";
import { useI18n } from "../i18n/useI18n";
import { windows } from "../platform";
import { MicWarning } from "../settings/MicCheck";
import { useMicAccess } from "../settings/useMicAccess";
import { Button } from "./Button";
import { MicrophoneSelect, useMicrophones } from "./MicrophonePicker";

export function useMicrophoneSetup(device: string | null, enabled: boolean, foreground = true) {
  const access = useMicAccess(enabled);
  const allowed = access.status === "granted" || access.status === "unknown";
  // Keep a pending system prompt alive, but never reuse an input list from before it took focus.
  const devices = useMicrophones(device, enabled && allowed && foreground);
  const checking =
    !!access.checking || (allowed ? devices.checking : !access.status && !access.error);
  return {
    ...access,
    allowed,
    devices,
    ready: !checking && allowed && devices.available,
    checking,
  };
}

type Props = {
  access: ReturnType<typeof useMicrophoneSetup>;
  select: (device: string | null) => void;
  onStart?: () => void;
  onCancel?: () => void;
  verification?: { check: () => void; busy: boolean };
};

function OpenSettings({ variant = "link" }: { variant?: "link" | "primary" }) {
  const { language, explain } = useI18n();
  const [error, report] = useState("");
  async function open() {
    report("");
    try {
      await audio.openMicrophoneSettings();
    } catch (cause) {
      report(errorValue(cause));
    }
  }
  return (
    <>
      <Button type="button" variant={variant} onClick={open}>
        {recording[language].systemSettings} <ExternalLink />
      </Button>
      {error && <p role="alert">{explain(error)}</p>}
    </>
  );
}

export function MicrophoneSetup({ access, select, onStart, onCancel, verification }: Props) {
  const { language, actions, explain } = useI18n();
  const copy = recording[language];
  const { status, allowed, error, request, refresh } = access;
  const needsCheck = status === "unknown" && verification;

  return (
    <div className="microphone-setup grid justify-items-center text-center">
      {needsCheck && <p>{copy.checkPrivacy}</p>}
      <MicWarning status={status} />
      {error && <p role="alert">{explain(error)}</p>}
      {!status && !error && <p role="status">{copy.checkingAccess}</p>}
      {allowed && (
        <div className={verification ? "w-full text-start" : "surface w-full text-start"}>
          <MicrophoneSelect
            label={copy.microphone}
            devices={access.devices}
            select={select}
            required
          />
          {status === "unknown" && (
            <>
              <p className="hint">
                {!verification && `${copy.onOpen} `}
                {windows ? copy.windows : copy.inputSettings}
              </p>
              {windows && <OpenSettings />}
            </>
          )}
        </div>
      )}
      <div className="actions justify-center empty:hidden">
        {onCancel && (
          <Button type="button" onClick={onCancel}>
            {actions.cancel}
          </Button>
        )}
        {error && (
          <Button type="button" onClick={refresh}>
            {copy.tryAgain}
          </Button>
        )}
        {status === "prompt" && (
          <Button type="button" variant="primary" onClick={request}>
            <Mic /> {copy.allow}
          </Button>
        )}
        {status === "denied" && <OpenSettings variant="primary" />}
        {needsCheck && (
          <Button
            type="button"
            variant="primary"
            onClick={verification.check}
            disabled={!access.ready || verification.busy}
          >
            {verification.busy ? copy.checking : copy.check}
          </Button>
        )}
        {allowed && onStart && (
          <Button type="button" variant="primary" onClick={onStart} disabled={!access.ready}>
            {callMessages[language].start}
          </Button>
        )}
      </div>
    </div>
  );
}
