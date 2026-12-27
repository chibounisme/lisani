import { Mic, MicOff, PhoneOff, Video, VideoOff, X } from "lucide-react";
import { useRef } from "react";
import { callMessages } from "../i18n/conversation";
import { practice } from "../i18n/practice";
import { recording } from "../i18n/setup";
import { useI18n } from "../i18n/useI18n";
import { keys, mac } from "../platform";
import { Button } from "../ui/Button";
import { IconButton } from "../ui/IconButton";
import { MicrophonePicker } from "../ui/MicrophonePicker";
import { useOnline } from "../ui/useOnline";
import { Signal } from "./Signal";
import type { State } from "./useRoom";

type Props = { room: State; ref: React.Ref<HTMLDivElement>; optionHint?: string };

export function Controls({ room, ref, optionHint }: Props) {
  const { language } = useI18n();
  const copy = callMessages[language];
  const sound = recording[language];
  const text = practice[language];
  const { devices, device, select, settings, speaking, toggleCamera, current } = room;
  const online = useOnline();
  const mic = useRef<HTMLButtonElement>(null);
  const previous = useRef<HTMLElement | null>(null);
  const { camera, muted, pause, resume, switching, meter, error, cue } = devices;
  const available = current.current?.session.cameraAvailable;
  const micLabel = muted ? sound.unmute : sound.mute;
  const cameraLabel = camera ? copy.cameraOff : copy.cameraOn;
  const cameraHint = room.videoReview ? text.cameraReview : text.cameraPrivate;
  return (
    <div className="turn" ref={ref}>
      <div className="signal-row">
        <Signal meter={muted ? undefined : meter} speaking={speaking} />
        <div className="call-hint">
          {error ? (
            <p role="alert">{error === "pauseFailed" ? text.pauseFailed : copy[error]}</p>
          ) : optionHint ? (
            <p aria-hidden="true">{optionHint}</p>
          ) : muted ? (
            <p role="status">{online ? sound.muted : copy.reconnectReply}</p>
          ) : devices.delayed ? (
            <p role="status">{copy.videoDelayed}</p>
          ) : cue && settings.liveCue ? (
            <>
              <p role="status">{text[cue]}</p>
              <IconButton
                label={text.hideHint}
                onFocus={({ relatedTarget }) => {
                  previous.current = relatedTarget instanceof HTMLElement ? relatedTarget : null;
                }}
                onClick={() => {
                  devices.dismissCue();
                  const target = previous.current?.isConnected ? previous.current : mic.current;
                  target?.focus({ preventScroll: true });
                }}
              >
                <X />
              </IconButton>
            </>
          ) : null}
          {!camera && available && !error && !muted && !(cue && settings.liveCue) && (
            <p className="camera-privacy" aria-hidden="true">
              {cameraHint}
            </p>
          )}
        </div>
      </div>
      <MicrophonePicker
        device={device}
        compact
        label={sound.microphone}
        prepare={pause}
        busy={switching}
        select={(id) => {
          select(id);
          void devices.switchMic(id);
        }}
      />
      <fieldset className="call-controls" aria-label={text.controls} dir="ltr">
        <Button
          className="camera-button"
          data-active={camera}
          title={!available ? copy.cameraUnavailable : camera ? copy.cameraOff : cameraHint}
          disabled={!camera && (!available || muted || switching || devices.opening)}
          onClick={toggleCamera}
        >
          {camera ? <VideoOff /> : <Video />}
          <bdi>{cameraLabel}</bdi>
        </Button>
        <Button
          ref={mic}
          className="record-button"
          variant={muted ? "primary" : "secondary"}
          title={sound.shortcut(micLabel, keys.record)}
          aria-keyshortcuts={mac ? "Meta+Enter" : "Control+Enter"}
          onClick={muted ? resume : pause}
          disabled={muted && (!online || switching)}
        >
          {muted ? <Mic /> : <MicOff />}
          <bdi>{micLabel}</bdi>
        </Button>
        <Button variant="danger" title={text.endHelp} onClick={() => room.finish()}>
          <PhoneOff />
          <bdi>{copy.endCall}</bdi>
        </Button>
      </fieldset>
    </div>
  );
}
