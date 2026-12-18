import { Mic, Square } from "lucide-react";
import { type ReactNode, useRef } from "react";
import type { Take } from "../desktop";
import { mac, recordKeys } from "../platform";
import { LiveInput } from "./LiveInput";
import { MicrophonePicker } from "./MicrophonePicker";
import type { Turn } from "./turn";
import { useRecorder } from "./useRecorder";

type Props = {
  english: boolean;
  device: string | null;
  selectDevice: (device: string | null) => void;
  onTake: (take: Take) => void;
  onActive: (isActive: boolean) => void;
  turn: Turn;
  children: ReactNode;
};

const labels = {
  ready: "Start speaking",
  opening: "Connecting…",
  recording: "Done speaking",
  stopping: "Finishing…",
  discarding: "Discarding…",
};

export function Recorder({
  english,
  device,
  selectDevice,
  onTake,
  onActive,
  turn,
  children,
}: Props) {
  const { phase, input, failure, switching, choose, prepareChoice, toggle, end } = useRecorder(
    device,
    onActive,
    onTake,
    turn,
    selectDevice,
  );
  const button = useRef<HTMLButtonElement>(null);
  const active = phase === "recording";
  const locked = phase !== "ready" && !active;
  return (
    <div className={active ? "recorder live" : "recorder"}>
      <button
        type="button"
        className="primary prominent record-button"
        ref={button}
        title={active ? `${recordKeys} · Esc to discard` : recordKeys}
        aria-keyshortcuts={mac ? "Meta+Enter" : "Control+Enter"}
        aria-disabled={locked}
        onClick={toggle}
      >
        {active ? <Square size={14} fill="currentColor" /> : <Mic />}
        {labels[phase]}
      </button>
      <MicrophonePicker
        compact
        label="Microphone"
        device={device}
        select={choose}
        active={input?.name}
        prepare={prepareChoice}
        busy={switching}
        disabled={locked}
      />
      <span className="sr-only" role="status">
        {active && input ? `Microphone on. ${input.name}. Escape discards this take.` : ""}
      </span>
      {failure?.device === device && <p role="alert">{failure.message}</p>}
      {active && input && (
        <LiveInput
          english={english}
          turn={turn}
          pause={input.pause}
          onEnd={end}
          focusDone={() => button.current?.focus({ preventScroll: true })}
        />
      )}
      {phase === "ready" && (
        <>
          {turn.mode === "hold" && (
            <p className="hint">
              Hold <bdi>{recordKeys}</bdi> to talk.{" "}
              {turn.reviewWords ? "Release to review." : "Release to send."}
            </p>
          )}
          {children}
        </>
      )}
    </div>
  );
}
