import { ChevronDown } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { audio, type Microphone } from "../desktop";
import { errorValue } from "../i18n/errors";
import { recording } from "../i18n/setup";
import { useI18n } from "../i18n/useI18n";
import { Button } from "./Button";

type Props = {
  label: string;
  compact?: boolean;
  busy?: boolean;
  prepare?: () => void;
  device: string | null;
  select: (device: string | null) => void;
};

export function useMicrophones(device: string | null, enabled = true) {
  const [list, setList] = useState<{ inputs?: Microphone[]; error?: string; checking?: boolean }>(
    {},
  );
  const latest = useRef(0);
  const refresh = useCallback(async () => {
    const id = ++latest.current;
    setList((old) => ({ ...old, checking: true }));
    try {
      const inputs = await audio.inputs();
      if (id === latest.current) setList({ inputs });
    } catch (error) {
      if (id === latest.current) setList(({ inputs }) => ({ inputs, error: errorValue(error) }));
    }
  }, []);
  useEffect(() => {
    if (!enabled) {
      setList({});
      return;
    }
    void refresh();
    window.addEventListener("focus", refresh);
    navigator.mediaDevices?.addEventListener("devicechange", refresh);
    return () => {
      latest.current++;
      window.removeEventListener("focus", refresh);
      navigator.mediaDevices?.removeEventListener("devicechange", refresh);
    };
  }, [enabled, refresh]);
  const { inputs = [], error } = list;
  const current = inputs.find((input) => input.id === device);
  const fallback = inputs.find((input) => input.isDefault);
  const available = !error && !!(device ? current : fallback);
  const checking = !!list.checking || (!list.inputs && !error);
  return { device, inputs, current, fallback, error, available, checking, refresh };
}

export function MicrophonePicker({ device, ...props }: Props) {
  const devices = useMicrophones(device);
  return <MicrophoneSelect {...props} devices={devices} />;
}

export function MicrophoneSelect({
  label,
  select,
  compact,
  busy,
  prepare,
  devices,
  required,
}: Omit<Props, "device"> & { devices: ReturnType<typeof useMicrophones>; required?: boolean }) {
  const { language, explain } = useI18n();
  const copy = recording[language];
  const { device, inputs, current, fallback, error, available, checking, refresh } = devices;
  const name =
    current?.name || (device ? copy.disconnected : fallback?.name || copy.defaultInput());
  return (
    <>
      <label className={compact ? "input-source" : "setting microphone-setting"} title={name}>
        {compact ? (
          <span aria-hidden="true">
            <bdi>{busy ? copy.switching : name}</bdi>
            <ChevronDown />
          </span>
        ) : (
          label
        )}
        <select
          value={device ?? ""}
          aria-label={label}
          aria-busy={busy || undefined}
          disabled={busy}
          onPointerDown={prepare}
          onKeyDown={(event) => {
            if (event.key !== "Tab" && event.key !== "Escape") prepare?.();
          }}
          onChange={(event) => select(event.target.value || null)}
        >
          <option value="">{copy.defaultInput(fallback?.name)}</option>
          {device && !current && <option value={device}>{copy.disconnected}</option>}
          {inputs.map((i) => (
            <option key={i.id} value={i.id} dir="auto">
              {i.name}
            </option>
          ))}
        </select>
      </label>
      {error && <p role="alert">{explain(error)}</p>}
      {required && !available && !checking && (
        <div className="actions">
          {!error && <p role="alert">{inputs.length ? copy.reconnect : copy.noInput}</p>}
          <Button variant="link" onClick={refresh}>
            {copy.recheck}
          </Button>
        </div>
      )}
    </>
  );
}
