import { Mic, Square } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { audio, explain, type Take } from "../desktop";
import { mac, recordKeys } from "../platform";
import { MicrophonePicker } from "./MicrophonePicker";
import { stopSpeaking } from "./ReadAloud";

type Phase = "ready" | "opening" | "recording" | "stopping";

function Level({ onInterrupted }: { onInterrupted: () => void }) {
  const [level, setLevel] = useState(0);
  useEffect(() => {
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    async function poll() {
      try {
        const state = await audio.meter();
        if (!active) return;
        if (state.interrupted) {
          onInterrupted();
          return;
        }
        setLevel(Math.min(1, Math.sqrt(state.level * 2.5)));
        timer = setTimeout(poll, 90);
      } catch {
        if (active) onInterrupted();
      }
    }
    void poll();
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [onInterrupted]);
  return (
    <span aria-hidden="true" className="meter">
      <span style={{ transform: `scaleX(${level})` }} />
    </span>
  );
}

export function Recorder({
  device,
  selectDevice,
  interrupted,
  onTake,
  onActive,
}: {
  device: string | null;
  selectDevice: (device: string | null) => void;
  interrupted: boolean;
  onTake: (take: Take) => void;
  onActive: (isActive: boolean) => void;
}) {
  const [phase, setPhase] = useState<Phase>("ready");
  const [error, setError] = useState("");
  const busy = useRef(false);
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    function shortcut(event: KeyboardEvent) {
      const modifier = mac ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey;
      if (
        !modifier ||
        event.shiftKey ||
        event.altKey ||
        event.key !== "Enter" ||
        event.repeat ||
        event.isComposing ||
        event.defaultPrevented ||
        document.querySelector("dialog[open]")
      )
        return;
      event.preventDefault();
      button.current?.click();
    }
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, []);
  const active = phase === "recording";
  const locked = phase === "opening" || phase === "stopping";
  const toggle = async () => {
    if (busy.current || locked) return;
    busy.current = true;
    try {
      if (active) {
        setPhase("stopping");
        const take = await audio.finish();
        onActive(false);
        onTake(take);
      } else {
        onActive(true);
        stopSpeaking();
        setPhase("opening");
        await audio.start(device);
        setPhase("recording");
      }
    } catch (error) {
      onActive(false);
      setError(explain(error));
      setPhase("ready");
    } finally {
      busy.current = false;
    }
  };
  return (
    <div className="recorder">
      {(error || interrupted) && (
        <div inert={active || locked}>
          {error && <p role="alert">{error}</p>}
          <MicrophonePicker
            label="Microphone for this practice"
            device={device}
            select={selectDevice}
          />
        </div>
      )}
      <div className="mic-status">
        <span role="status">
          {active
            ? "Recording"
            : phase === "opening"
              ? "Connecting microphone…"
              : phase === "stopping"
                ? "Finishing…"
                : "Microphone off"}
        </span>
        {active && <Level onInterrupted={toggle} />}
      </div>
      <button
        type="button"
        className={active ? "primary recording" : "primary"}
        ref={button}
        title={recordKeys}
        aria-keyshortcuts={mac ? "Meta+Enter" : "Control+Enter"}
        aria-disabled={locked}
        onClick={toggle}
      >
        {active ? (
          <>
            <Square size={14} fill="currentColor" />
            Done speaking
          </>
        ) : (
          <>
            <Mic />
            Start speaking
          </>
        )}
      </button>
    </div>
  );
}
