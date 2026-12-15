import { ChevronDown, Mic } from "lucide-react";
import { useEffect, useState } from "react";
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

export function MicrophonePicker({
  label,
  device,
  select,
  compact,
  active,
  busy,
  disabled,
  prepare,
}: Props) {
  const [inputs, devices] = useState<Microphone[]>([]);
  const [error, report] = useState("");
  useEffect(() => {
    let request = 0;
    async function refresh() {
      const current = ++request;
      try {
        const list = await audio.inputs();
        if (request !== current) return;
        devices(list);
        report("");
      } catch (e) {
        if (request === current) report(explain(e));
      }
    }
    void refresh();
    window.addEventListener("focus", refresh);
    navigator.mediaDevices?.addEventListener("devicechange", refresh);
    return () => {
      request++;
      window.removeEventListener("focus", refresh);
      navigator.mediaDevices?.removeEventListener("devicechange", refresh);
    };
  }, []);
  const current = inputs.find((input) => input.id === device);
  const fallback = inputs.find((input) => input.isDefault);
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
    </>
  );
}
