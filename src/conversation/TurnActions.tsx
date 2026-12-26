import { Ellipsis, SlidersHorizontal, Video, VideoOff, X } from "lucide-react";
import { type ComponentProps, type ReactNode, useState } from "react";
import { callMessages } from "../i18n/conversation";
import { useI18n } from "../i18n/useI18n";
import { Button } from "../ui/Button";
import { Dialog } from "../ui/Dialog";
import { IconButton } from "../ui/IconButton";
import { Recorder } from "../ui/Recorder";
import type { ConversationClient } from "./api";
import { HandsFree } from "./HandsFree";
import type { useCallCamera } from "./useCallCamera";

type Props = Omit<ComponentProps<typeof Recorder>, "children" | "disabled"> & {
  camera: ReturnType<typeof useCallCamera>;
  client: ConversationClient;
  muted: boolean;
  mute: (value: boolean) => void;
  paused: boolean;
  openSettings: () => void;
  exit: ReactNode;
  active: boolean;
  online: boolean;
  children: ReactNode;
};

export function TurnActions({
  camera,
  client,
  muted,
  mute,
  paused,
  openSettings,
  exit,
  active,
  waiting,
  speaking,
  online,
  children,
  ...recorder
}: Props) {
  const { language, actions } = useI18n();
  const copy = callMessages[language];
  const [confirming, confirm] = useState(false);
  const locked = active || waiting;
  function controls(
    button: ReactNode,
    discard?: () => void,
    toggleCamera: () => void = camera.toggle,
    pause?: () => void,
  ) {
    return (
      <>
        <div className="call-controls" dir="ltr">
          {discard ? (
            <IconButton label={copy.discard} onClick={discard}>
              <X />
            </IconButton>
          ) : (
            <IconButton
              label={copy.settings}
              disabled={locked || camera.pending}
              onClick={() => {
                pause?.();
                openSettings();
              }}
            >
              <SlidersHorizontal />
            </IconButton>
          )}
          {camera.available && (
            <Button
              className="camera-button"
              aria-label={camera.enabled ? copy.cameraOff : copy.cameraOn}
              aria-pressed={camera.enabled}
              disabled={locked || camera.pending}
              onClick={() => (camera.enabled ? toggleCamera() : confirm(true))}
            >
              {camera.pending ? <Ellipsis /> : camera.enabled ? <Video /> : <VideoOff />}
              {camera.enabled ? copy.on : copy.off}
            </Button>
          )}
          {button}
          {exit}
        </div>
        {confirming && (
          <Dialog title={copy.consent} onClose={() => confirm(false)}>
            <p>{copy.shareCamera}</p>
            <div className="actions">
              <Button onClick={() => confirm(false)}>{actions.cancel}</Button>
              <Button
                variant="primary"
                onClick={() => {
                  confirm(false);
                  toggleCamera();
                }}
              >
                {copy.cameraOn}
              </Button>
            </div>
          </Dialog>
        )}
      </>
    );
  }
  return (
    <div className="turn">
      {!active && children}
      {!locked && camera.unavailable && <p role="alert">{copy.cameraUnavailable}</p>}
      {!locked && !online && <p role="status">{copy.reconnectReply}</p>}
      {client.setup.live ? (
        <HandsFree
          client={client}
          muted={muted}
          mute={mute}
          paused={paused || !online}
          confirming={confirming}
          camera={camera}
          waiting={waiting}
          speaking={speaking}
          device={recorder.device}
          selectDevice={recorder.selectDevice}
          onTake={recorder.onTake}
        >
          {(button, toggleCamera, pause) => controls(button, undefined, toggleCamera, pause)}
        </HandsFree>
      ) : (
        <Recorder
          {...recorder}
          speaking={speaking}
          waiting={waiting || (!online && !active)}
          disabled={camera.pending || confirming || paused}
        >
          {controls}
        </Recorder>
      )}
    </div>
  );
}
