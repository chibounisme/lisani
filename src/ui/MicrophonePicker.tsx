import { useEffect, useState } from "react";
import { audio, explain, type Microphone } from "../desktop";

type Props = {
  label: string;
  device: string | null;
  select: (device: string | null) => void;
};

export function MicrophonePicker({ label, device, select }: Props) {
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
  return (
    <>
      <label className="setting">
        {label}
        <select value={device ?? ""} onChange={(event) => select(event.target.value || null)}>
          <option value="">System default</option>
          {device && !inputs.some((i) => i.id === device) && (
            <option value={device}>Disconnected input</option>
          )}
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
