import { Check, ExternalLink, Mic } from "lucide-react";
import { type ReactNode, useState } from "react";
import { audio, explain } from "../desktop";
import { actions } from "../i18n/messages";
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

function OpenSettings({ primary = false }: { primary?: boolean }) {
  const [error, report] = useState("");
  async function open() {
    report("");
    try {
      await audio.openMicrophoneSettings();
    } catch (cause) {
      report(explain(cause));
    }
  }
  return (
    <>
      <button type="button" className={primary ? "primary prominent" : "link"} onClick={open}>
        Open System Settings <ExternalLink />
      </button>
      {error && <p role="alert">{error}</p>}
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
  const { status, allowed, error, request, refresh } = access;
  const granted = status === "granted" || verification?.checked;
  const needsCheck = !granted && verification;
  return (
    <div className="microphone-setup grid justify-items-center gap-4 text-center">
      {verification && status === "unknown" ? (
        <p>
          Lisani briefly opens your microphone to check access now and again before the call. No
          audio from these checks is saved or sent.
        </p>
      ) : (
        <p>
          You’ll answer your AI partner out loud. Your microphone stays off until you choose{" "}
          <strong>Start speaking</strong>.
        </p>
      )}
      <MicWarning status={status} />
      {error && <p role="alert">{error}</p>}
      {!status && !error && <p role="status">Checking microphone access…</p>}
      {allowed && (
        <>
          <div className="surface w-full px-5 py-3 text-start">
            <MicrophoneSelect
              label="Microphone"
              devices={access.devices}
              select={select}
              required
            />
            {granted ? (
              <p className="flex items-center gap-2 text-control" role="status">
                <Check /> Microphone access allowed
              </p>
            ) : (
              <>
                <p className="hint">
                  {!verification && "Lisani can only check access when you start speaking. "}
                  {windows
                    ? "Allow desktop apps to use the microphone in Windows Settings."
                    : "Check your input in your computer’s sound settings."}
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
            Try again
          </button>
        )}
        {status === "prompt" && (
          <button type="button" className="primary prominent" onClick={request}>
            <Mic /> Allow microphone
          </button>
        )}
        {status === "denied" && <OpenSettings primary />}
        {allowed && (
          <button
            type="button"
            className="primary prominent"
            onClick={needsCheck ? verification.check : onContinue}
            disabled={!access.ready || verification?.busy || (!needsCheck && !onContinue)}
          >
            {verification?.busy ? "Checking microphone…" : needsCheck ? "Check microphone" : "Done"}
          </button>
        )}
      </div>
    </div>
  );
}
