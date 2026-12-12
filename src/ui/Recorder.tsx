import { Mic, Square, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { audio, explain, type Take } from "../desktop";
import { mac, recordKeys } from "../platform";
import { LiveInput } from "./LiveInput";
import { MicrophonePicker } from "./MicrophonePicker";
import { stopSpeaking } from "./ReadAloud";

type Phase = "ready" | "opening" | "recording" | "stopping";

export function Recorder({
  english = true,
  showPicker = true,
  device,
  selectDevice,
  checkInput,
  onTake,
  onActive,
}: {
  english?: boolean;
  showPicker?: boolean;
  device: string | null;
  selectDevice: (device: string | null) => void;
  checkInput: boolean;
  onTake: (take: Take) => void;
  onActive: (isActive: boolean) => void;
}) {
  const [phase, setPhase] = useState<Phase>("ready");
  const [input, setInput] = useState("");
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
  const toggle = async (discard = false) => {
    if (busy.current || locked) return;
    busy.current = true;
    try {
      if (active) {
        setPhase("stopping");
        if (discard) await audio.cancel();
        else onTake(await audio.finish());
        setPhase("ready");
        onActive(false);
        setError("");
      } else {
        onActive(true);
        stopSpeaking();
        setPhase("opening");
        setInput(await audio.start(device));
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
      <div className="input-space">
        {!active && (error || checkInput) && (
          <div inert={active || locked}>
            {error && <p role="alert">{error}</p>}
            {showPicker && (
              <MicrophonePicker
                label="Microphone for this practice"
                device={device}
                select={selectDevice}
              />
            )}
          </div>
        )}
        {active && <LiveInput english={english} onInterrupted={() => void toggle()} />}
      </div>
      <div className="mic-status">
        <span role="status" data-live={active}>
          {active ? (
            <>
              <span>Recording</span>
              {input && <bdi title={input}>{input}</bdi>}
            </>
          ) : phase === "opening" ? (
            "Connecting microphone…"
          ) : phase === "stopping" ? (
            "Finishing…"
          ) : (
            "Microphone off"
          )}
        </span>
      </div>
      <div className="record-controls">
        <button
          type="button"
          className={active ? "primary recording" : "primary"}
          ref={button}
          title={recordKeys}
          aria-keyshortcuts={mac ? "Meta+Enter" : "Control+Enter"}
          aria-disabled={locked}
          onClick={() => void toggle()}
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
        {active && (
          <button
            className="icon"
            type="button"
            aria-label="Cancel recording"
            title="Cancel recording"
            onClick={() => void toggle(true)}
          >
            <X />
          </button>
        )}
      </div>
    </div>
  );
}
