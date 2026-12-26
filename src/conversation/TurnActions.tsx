import { Ellipsis, SlidersHorizontal, Video, VideoOff } from "lucide-react";
import { type ComponentProps, type ReactNode, useState } from "react";
import { callMessages } from "../i18n/conversation";
import { useI18n } from "../i18n/useI18n";
import { Button } from "../ui/Button";
import { Dialog } from "../ui/Dialog";
import { IconButton } from "../ui/IconButton";
import { HandsFree } from "./HandsFree";

type Props = Omit<ComponentProps<typeof HandsFree>, "children" | "confirming"> & {
  openSettings: () => void;
  exit: ReactNode;
  online: boolean;
  children: ReactNode;
};

export function TurnActions({ openSettings, exit, online, children, ...input }: Props) {
  const { language, actions } = useI18n();
  const copy = callMessages[language];
  const [confirming, confirm] = useState(false);
  const { camera, waiting, paused } = input;
  return (
    <div className="turn">
      {children}
      {!waiting && camera.unavailable && <p role="alert">{copy.cameraUnavailable}</p>}
      {!waiting && !online && <p role="status">{copy.reconnectReply}</p>}
      <HandsFree {...input} paused={paused || !online} confirming={confirming}>
        {(button, toggleCamera, pause) => (
          <>
            <div className="call-controls" dir="ltr">
              <IconButton
                label={copy.settings}
                disabled={waiting || camera.pending}
                onClick={() => {
                  pause();
                  openSettings();
                }}
              >
                <SlidersHorizontal />
              </IconButton>
              {camera.available && (
                <Button
                  className="camera-button"
                  aria-pressed={camera.enabled}
                  disabled={waiting || camera.pending}
                  onClick={() => (camera.enabled ? toggleCamera() : confirm(true))}
                >
                  {camera.pending ? <Ellipsis /> : camera.enabled ? <Video /> : <VideoOff />}
                  {camera.enabled ? copy.cameraOff : copy.cameraOn}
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
        )}
      </HandsFree>
    </div>
  );
}
