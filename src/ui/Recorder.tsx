import { Ellipsis, Mic, Send } from "lucide-react";
import type { ReactNode } from "react";
import type { Take } from "../desktop";
import { recording } from "../i18n/Recording";
import { useI18n } from "../i18n/useI18n";
import { mac, recordKeys } from "../platform";
import { Button } from "./Button";
import { LiveInput } from "./LiveInput";
import { MicrophonePicker } from "./MicrophonePicker";
import { SignalBars } from "./SignalBars";
import type { Turn } from "./turn";
import { useRecorder } from "./useRecorder";

type Props = {
  waiting: boolean;
  speaking: boolean;
  disabled: boolean;
  device: string | null;
  selectDevice: (device: string | null) => void;
  onTake: (take: Take) => void;
  onActive: (isActive: boolean) => void;
  turn: Turn;
  children: (button: ReactNode, discard?: () => void) => ReactNode;
};

export function Recorder({
  waiting,
  speaking,
  disabled: pending,
  device,
  selectDevice,
  onTake,
  onActive,
  turn,
  children,
}: Props) {
  const { language } = useI18n();
  const copy = recording[language];
  const disabled = waiting || pending;
  const { phase, input, failure, switching, choose, prepareChoice, toggle, end } = useRecorder(
    device,
    onActive,
    onTake,
    turn,
    selectDevice,
    disabled,
  );
  const active = phase === "recording";
  const locked = phase !== "ready" && !active;
  const finish = copy.send;
  const label = active ? finish : copy[phase];
  const shortcut = !disabled && !locked && !(active && turn.mode === "hold");
  const title = [label, shortcut && copy.shortcut(recordKeys), active && copy.escape]
    .filter(Boolean)
    .join(" · ");
  return (
    <div className="recorder">
      <span className="sr-only" role="status">
        {active && input ? copy.micOn(input.name) : ""}
      </span>
      {active && input ? (
        <LiveInput turn={turn} onEnd={end} />
      ) : (
        <div className="signal-row">
          <SignalBars speaking={speaking} />
          {!waiting && phase === "ready" && (
            <p role="status">{turn.mode === "hold" ? copy.hold(recordKeys) : copy.tap}</p>
          )}
        </div>
      )}
      {failure?.device === device && failure.camera === turn.camera && (
        <p role="alert">{failure.message}</p>
      )}
      <MicrophonePicker
        compact
        label={copy.microphone}
        device={device}
        select={choose}
        active={input?.name}
        prepare={prepareChoice}
        busy={switching}
        disabled={waiting || locked || (turn.camera && !!input)}
      />
      {children(
        <Button
          variant="primary"
          className="record-button"
          title={title}
          aria-keyshortcuts={shortcut ? (mac ? "Meta+Enter" : "Control+Enter") : undefined}
          disabled={disabled}
          aria-disabled={disabled || locked}
          onClick={toggle}
        >
          {locked ? <Ellipsis /> : active ? <Send /> : <Mic />} {label}
        </Button>,
        active ? () => void end("cancel") : undefined,
      )}
    </div>
  );
}
