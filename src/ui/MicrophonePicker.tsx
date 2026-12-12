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
    let current = true;
    audio
      .inputs()
      .then((list) => {
        if (current) devices(list);
      })
      .catch((e) => {
        if (current) report(explain(e));
      });
    return () => {
      current = false;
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
