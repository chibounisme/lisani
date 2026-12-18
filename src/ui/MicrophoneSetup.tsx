import { Check, ExternalLink, Mic } from "lucide-react";
import { type ReactNode, useState } from "react";
import { audio, explain as errorText } from "../desktop";
import { recording } from "../i18n/Recording";
import { useI18n } from "../i18n/useI18n";
import { windows } from "../platform";
import { MicWarning } from "../settings/MicCheck";
import { useMicAccess } from "../settings/useMicAccess";
import { MicrophoneSelect, useMicrophones } from "./MicrophonePicker";

export function useMicrophoneSetup(device: string | null, enabled: boolean) {
  const access = useMicAccess(enabled);
  const allowed = access.status === "granted" || access.status === "unknown";
  const devices = useMicrophones(device, enabled && allowed);
  return {
    ...access,
    allowed,
    devices,
    ready: allowed && devices.available,
    checking: allowed ? devices.checking : !access.status && !access.error,
  };
}

type Props = {
  access: ReturnType<typeof useMicrophoneSetup>;
  select: (device: string | null) => void;
  onContinue?: () => void;
  onCancel?: () => void;
  children?: ReactNode;
  verification?: { check: () => void; checked: boolean; busy: boolean };
};

function OpenSettings({ className = "link" }: { className?: string }) {
  const { language, explain } = useI18n();
  const [error, report] = useState("");
  async function open() {
    report("");
    try {
      await audio.openMicrophoneSettings();
    } catch (cause) {
      report(errorText(cause));
    }
  }
  return (
    <>
      <button type="button" className={className} onClick={open}>
        {recording[language].systemSettings} <ExternalLink />
      </button>
      {error && <p role="alert">{explain(error)}</p>}
    </>
  );
}

export function MicrophoneSetup({
  access,
  select,
  onContinue,
  onCancel,
  children,
  verification,
}: Props) {
  const { language, actions, explain } = useI18n();
  const copy = recording[language];
  const { status, allowed, error, request, refresh } = access;
  const granted = status === "granted" || verification?.checked;
  const needsCheck = !granted && verification;
  const action = verification ? "intro-next" : "primary prominent";
  return (
    <div className="microphone-setup grid justify-items-center text-center">
      {verification && needsCheck && status === "unknown" && <p>{copy.checkPrivacy}</p>}
      {!verification && <p>{copy.off}</p>}
      <MicWarning status={status} />
      {error && <p role="alert">{explain(error)}</p>}
      {!status && !error && <p role="status">{copy.checkingAccess}</p>}
      {allowed && (
        <>
          <div className={verification ? "w-full text-start" : "surface w-full text-start"}>
            <MicrophoneSelect
              label={copy.microphone}
              devices={access.devices}
              select={select}
              required
            />
            {granted ? (
              <p
                className={verification ? "sr-only" : "flex items-center gap-2 text-control"}
                role="status"
              >
                <Check /> {copy.allowed}
              </p>
            ) : (
              <>
                <p className="hint">
                  {!verification && `${copy.whenSpeaking} `}
                  {windows ? copy.windows : copy.inputSettings}
                </p>
                {windows && <OpenSettings />}
              </>
            )}
          </div>
          {children}
        </>
      )}
      <div className="actions justify-center empty:hidden">
        {onCancel && (
          <button type="button" className="secondary" onClick={onCancel}>
            {actions.cancel}
          </button>
        )}
        {error && (
          <button type="button" className="secondary" onClick={refresh}>
            {copy.tryAgain}
          </button>
        )}
        {status === "prompt" && (
          <button type="button" className={action} onClick={request}>
            <Mic /> {copy.allow}
          </button>
        )}
        {status === "denied" && <OpenSettings className={action} />}
        {allowed && (needsCheck || !verification) && (
          <button
            type="button"
            className={action}
            onClick={needsCheck ? verification.check : onContinue}
            disabled={!access.ready || verification?.busy || (!needsCheck && !onContinue)}
          >
            {verification?.busy ? copy.checking : needsCheck ? copy.check : copy.done}
          </button>
        )}
      </div>
    </div>
  );
}
