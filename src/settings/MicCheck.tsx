import { useEffect, useState } from "react";
import type { Options } from "../conversation/partners";
import { audio, type MicAccess } from "../desktop";
import { MicrophonePicker } from "../ui/MicrophonePicker";

export function MicCheck({ settings, update }: Options) {
  const [access, setAccess] = useState<MicAccess>("unknown");
  useEffect(() => {
    let request = 0;
    function refresh() {
      const current = ++request;
      audio.access().then(
        (result) => {
          if (current === request) setAccess(result);
        },
        () => {
          if (current === request) setAccess("unknown");
        },
      );
    }
    refresh();
    window.addEventListener("focus", refresh);
    return () => {
      request++;
      window.removeEventListener("focus", refresh);
    };
  }, []);
  return (
    <>
      <MicrophonePicker
        label="Microphone"
        device={settings.device}
        select={(device) => update({ device })}
      />
      {access === "denied" && (
        <p role="alert">Allow Lisani in System Settings → Privacy & Security → Microphone.</p>
      )}
      {access === "restricted" && <p role="alert">Microphone access is restricted on this Mac.</p>}
    </>
  );
}
