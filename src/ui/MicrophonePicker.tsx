import { ChevronDown, Mic } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { audio, explain, type Microphone } from "../desktop";

type Props = {
  label: string;
  compact?: boolean;
  active?: string;
  busy?: boolean;
  disabled?: boolean;
  prepare?: () => void;
  device: string | null;
  select: (device: string | null) => void;
};

export function useMicrophones(device: string | null, enabled = true) {
  const [list, setList] = useState<{ inputs?: Microphone[]; error?: string }>({});
  const latest = useRef(0);
  const refresh = useCallback(async () => {
    const id = ++latest.current;
    try {
      const inputs = await audio.inputs();
      if (id === latest.current) setList({ inputs });
    } catch (error) {
      if (id === latest.current) setList((old) => ({ ...old, error: explain(error) }));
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
  const checking = !list.inputs && !error;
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
  active,
  busy,
  disabled,
  prepare,
  devices,
  required,
}: Omit<Props, "device"> & { devices: ReturnType<typeof useMicrophones>; required?: boolean }) {
  const { device, inputs, current, fallback, error, available, checking, refresh } = devices;
  const name =
    active || current?.name || (device ? "Disconnected input" : fallback?.name || "System default");
  return (
    <>
      <label className={compact ? "input-source" : "setting microphone-setting"} title={name}>
        {compact ? (
          <span aria-hidden="true">
            <Mic />
            <bdi>{busy ? "Switching…" : name}</bdi>
            <ChevronDown />
          </span>
        ) : (
          label
        )}
        <select
          value={device ?? ""}
          aria-label={label}
          aria-busy={busy || undefined}
          disabled={disabled || busy}
          onPointerDown={prepare}
          onKeyDown={(event) => {
            if (event.key !== "Tab" && event.key !== "Escape") prepare?.();
          }}
          onChange={(event) => select(event.target.value || null)}
        >
          <option value="">System default{fallback && ` · ${fallback.name}`}</option>
          {device && !current && <option value={device}>Disconnected input</option>}
          {inputs.map((i) => (
            <option key={i.id} value={i.id}>
              {i.name}
            </option>
          ))}
        </select>
      </label>
      {error && <p role="alert">{error}</p>}
      {required && !available && !checking && (
        <div className="actions">
          {!error && (
            <p role="alert">
              {inputs.length
                ? "Choose a connected microphone."
                : "No microphone found. Connect one and check again."}
            </p>
          )}
          <button type="button" className="link" onClick={refresh}>
            Check again
          </button>
        </div>
      )}
    </>
  );
}
