import { Mic, Square } from "lucide-react";
import { type ReactNode, useEffect, useRef } from "react";
import type { MicAccess, Take } from "../desktop";
import { mac, recordKeys } from "../platform";
import { LiveInput } from "./LiveInput";
import { MicrophonePicker } from "./MicrophonePicker";
import type { Turn } from "./turn";
import { useRecorder } from "./useRecorder";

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
  turn,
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
  turn?: Turn;
  children?: ReactNode;
}) {
  const { phase, input, failure, setFailure, toggle, end } = useRecorder(
    device,
    onActive,
    onTake,
    turn,
  );
  const previousAccess = useRef(access);
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const before = previousAccess.current;
    previousAccess.current = access;
    if (access === "granted" && (before === "denied" || before === "restricted"))
      setFailure(undefined);
  }, [access, setFailure]);
  const active = phase === "recording";
  const locked = phase !== "ready" && !active;
  return (
    <div className={active ? "recorder live" : "recorder"} data-captions={english && !follow}>
      <div className="record-controls">
        <button
          type="button"
          className="primary"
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
        {(active || (turn && phase === "opening")) && (
          <button
            className="quiet"
            type="button"
            onClick={(event) => {
              if (event.currentTarget === document.activeElement)
                button.current?.focus({ preventScroll: true });
              void end("cancel");
            }}
          >
            Cancel recording
          </button>
        )}
      </div>
      {turn?.mode === "hold" && phase === "ready" && (
        <p className="hint">
          Hold <bdi>{recordKeys}</bdi> to talk.{" "}
          {turn.reviewWords ? "Release to review your words." : "Release to send."}
        </p>
      )}
      <div className="mic-status" role="status" data-live={active}>
        {active && (
          <>
            <span>Recording</span>
            {input && <bdi title={input.name}>{input.name}</bdi>}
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
        {active && input && (
          <LiveInput
            english={english}
            follow={follow}
            turn={turn}
            pause={input.pause}
            onEnd={end}
            focusDone={() => button.current?.focus({ preventScroll: true })}
          />
        )}
      </div>
      {phase === "ready" && children}
    </div>
  );
}
