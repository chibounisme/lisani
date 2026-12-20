import { Ellipsis, Settings, Video, VideoOff } from "lucide-react";
import type { ComponentProps, ReactNode, Ref } from "react";
import { callMessages } from "../i18n/conversation";
import { useI18n } from "../i18n/useI18n";
import { IconButton } from "../ui/IconButton";
import { Recorder } from "../ui/Recorder";
import type { useCallCamera } from "./useCallCamera";

type Props = Omit<ComponentProps<typeof Recorder>, "children" | "disabled"> & {
  camera: ReturnType<typeof useCallCamera>;
  settingsButton: Ref<HTMLButtonElement>;
  openSettings: () => void;
  exit: ReactNode;
  active: boolean;
  online: boolean;
  children: ReactNode;
};

export function TurnActions({
  camera,
  settingsButton,
  openSettings,
  exit,
  active,
  waiting,
  online,
  children,
  ...recorder
}: Props) {
  const { language } = useI18n();
  const copy = callMessages[language];
  const locked = active || waiting;
  function controls(button: ReactNode) {
    return (
      <div className="call-controls" dir="ltr">
        <IconButton
          label={copy.settings}
          ref={settingsButton}
          disabled={locked}
          onClick={openSettings}
        >
          <Settings />
        </IconButton>
        {camera.available && (
          <IconButton
            className="camera-button"
            label={camera.enabled ? copy.cameraOff : copy.cameraOn}
            title={camera.enabled ? copy.cameraOff : copy.shareCamera}
            aria-pressed={camera.enabled}
            disabled={locked || camera.pending}
            onClick={camera.toggle}
          >
            {camera.pending ? <Ellipsis /> : camera.enabled ? <Video /> : <VideoOff />}
          </IconButton>
        )}
        {button}
        {exit}
      </div>
    );
  }
  return (
    <div className="turn">
      {!active && children}
      {!locked && camera.unavailable && <p role="alert">{copy.cameraUnavailable}</p>}
      {!locked && !online && <p role="status">{copy.reconnectReply}</p>}
      <Recorder {...recorder} waiting={waiting || (!online && !active)} disabled={camera.pending}>
        {controls}
      </Recorder>
    </div>
  );
}
