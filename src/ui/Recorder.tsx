import { Ellipsis, Mic, Square } from "lucide-react";
import { type ReactNode, useRef } from "react";
import type { Take } from "../desktop";
import { mac, recordKeys } from "../platform";
import { IconButton } from "./IconButton";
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
  children: (button: ReactNode) => ReactNode;
};

const labels = {
  ready: "Start speaking",
  opening: "Connecting…",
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
  const finish = turn.reviewWords ? "Review transcript" : "Send reply";
  const label = active ? finish : labels[phase];
  const shortcut = !locked && !(active && turn.mode === "hold");
  const title = [label, shortcut && recordKeys, active && "Esc to discard"]
    .filter(Boolean)
    .join(" · ");
  return (
    <div className="recorder">
      <span className="sr-only" role="status">
        {active && input ? `Microphone on. ${input.name}. Escape discards this take.` : ""}
      </span>
      {active && input && (
        <LiveInput
          english={english}
          turn={turn}
          pause={input.pause}
          onEnd={end}
          focusDone={() => button.current?.focus({ preventScroll: true })}
        />
      )}
      {failure?.device === device && <p role="alert">{failure.message}</p>}
      {phase === "ready" && turn.mode === "hold" && (
        <p className="hint">
          Hold <bdi>{recordKeys}</bdi> to talk.{" "}
          {turn.reviewWords ? "Release to review." : "Release to send."}
        </p>
      )}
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
      {children(
        <IconButton
          className="record-button"
          ref={button}
          label={label}
          title={title}
          aria-keyshortcuts={shortcut ? (mac ? "Meta+Enter" : "Control+Enter") : undefined}
          aria-disabled={locked}
          onClick={toggle}
        >
          {locked ? <Ellipsis /> : active ? <Square fill="currentColor" /> : <Mic />}
        </IconButton>,
      )}
    </div>
  );
}
