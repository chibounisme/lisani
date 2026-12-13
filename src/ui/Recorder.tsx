import { Mic, Square, X } from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { audio, explain, type MicAccess, type Take } from "../desktop";
import { mac, recordKeys } from "../platform";
import { LiveInput } from "./LiveInput";
import { MicrophonePicker } from "./MicrophonePicker";
import { stopSpeaking } from "./ReadAloud";

type Phase = "ready" | "opening" | "recording" | "stopping" | "discarding";

export function Recorder({
  access,
  english = true,
  showPicker = true,
  device,
  selectDevice,
  checkInput,
  onTake,
  follow,
  onActive,
  children,
}: {
  access?: MicAccess;
  english?: boolean;
  showPicker?: boolean;
  device: string | null;
  selectDevice: (device: string | null) => void;
  checkInput: boolean;
  onTake: (take: Take) => void;
  follow?: (text: string | null) => void;
  onActive: (isActive: boolean) => void;
  children?: ReactNode;
}) {
  const [phase, setPhase] = useState<Phase>("ready");
  const [input, setInput] = useState("");
  const [failure, setFailure] = useState<{ device: string | null; message: string }>();
  const previousAccess = useRef(access);
  const busy = useRef(false);
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const before = previousAccess.current;
    previousAccess.current = access;
    if (access === "granted" && (before === "denied" || before === "restricted"))
      setFailure(undefined);
  }, [access]);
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
  const locked = phase !== "ready" && !active;
  const toggle = async (discard = false) => {
    if (busy.current || locked) return;
    busy.current = true;
    try {
      if (active) {
        setPhase(discard ? "discarding" : "stopping");
        if (discard) await audio.cancel();
        else onTake(await audio.finish());
        setPhase("ready");
        onActive(false);
        setFailure(undefined);
      } else {
        onActive(true);
        stopSpeaking();
        setPhase("opening");
        setInput(await audio.start(device));
        setPhase("recording");
      }
    } catch (error) {
      onActive(false);
      setFailure({ device, message: explain(error) });
      setPhase("ready");
    } finally {
      busy.current = false;
    }
  };
  return (
    <div className={active ? "recorder glass" : "recorder"} data-captions={english && !follow}>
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
            onClick={(event) => {
              if (event.currentTarget === document.activeElement)
                button.current?.focus({ preventScroll: true });
              void toggle(true);
            }}
          >
            <X />
          </button>
        )}
      </div>
      <div className="mic-status" role="status" data-live={active}>
        {active && (
          <>
            <span>Recording</span>
            {input && <bdi title={input}>{input}</bdi>}
          </>
        )}
        {phase === "opening" && "Connecting microphone…"}
        {phase === "stopping" && "Finishing…"}
        {phase === "discarding" && "Discarding recording…"}
      </div>
      <div className="input-space">
        {phase === "ready" && (failure || checkInput) && (
          <div>
            {failure?.device === device && <p role="alert">{failure.message}</p>}
            {showPicker && (
              <MicrophonePicker
                label="Microphone for this practice"
                device={device}
                select={selectDevice}
              />
            )}
          </div>
        )}
        {active && (
          <LiveInput english={english} follow={follow} onInterrupted={() => void toggle()} />
        )}
      </div>
      {phase === "ready" && children}
    </div>
  );
}
