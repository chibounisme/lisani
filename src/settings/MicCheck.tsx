import type { Options } from "../conversation/partners";
import type { MicAccess } from "../desktop";
import { MicrophonePicker } from "../ui/MicrophonePicker";
import { useMicAccess } from "./useMicAccess";

export function MicWarning({ status }: { status?: MicAccess }) {
  if (status === "denied")
    return (
      <p role="alert">Allow Lisani in System Settings → Privacy &amp; Security → Microphone.</p>
    );
  if (status === "restricted")
    return <p role="alert">Microphone access is restricted on this Mac.</p>;
  return null;
}

export function MicCheck({ settings, update }: Options) {
  const { status, error } = useMicAccess();
  return (
    <>
      <MicrophonePicker
        label="Microphone"
        device={settings.device}
        select={(device) => update({ device })}
      />
      <MicWarning status={status} />
      {error && <p role="alert">{error}</p>}
    </>
  );
}
