import type { Options } from "../conversation/partners";
import type { MicAccess } from "../desktop";
import { shell } from "../i18n/shell";
import { useI18n } from "../i18n/useI18n";
import { MicrophonePicker } from "../ui/MicrophonePicker";
import { useMicAccess } from "./useMicAccess";

export function MicWarning({ status }: { status?: MicAccess }) {
  const copy = shell[useI18n().language];
  if (status === "denied") return <p role="alert">{copy.denied}</p>;
  if (status === "restricted") return <p role="alert">{copy.restricted}</p>;
  return null;
}

export function MicCheck({ settings, update }: Options) {
  const { language, explain } = useI18n();
  const { status, error } = useMicAccess();
  return (
    <>
      <MicrophonePicker
        label={shell[language].microphone}
        device={settings.device}
        select={(device) => update({ device })}
      />
      <MicWarning status={status} />
      {error && <p role="alert">{explain(error)}</p>}
    </>
  );
}
