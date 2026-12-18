import { Settings } from "lucide-react";
import type { ComponentProps, ReactNode, Ref } from "react";
import { IconButton } from "../ui/IconButton";
import { Recorder } from "../ui/Recorder";

type Props = Omit<ComponentProps<typeof Recorder>, "children"> & {
  settingsButton: Ref<HTMLButtonElement>;
  openSettings: () => void;
  exit: ReactNode;
  active: boolean;
  online: boolean;
  children: ReactNode;
};

export function TurnActions({
  settingsButton,
  openSettings,
  exit,
  active,
  online,
  children,
  ...recorder
}: Props) {
  function controls(button?: ReactNode) {
    return (
      <div className="call-controls">
        {!active && (
          <IconButton label="OpenAI settings" ref={settingsButton} onClick={openSettings}>
            <Settings />
          </IconButton>
        )}
        {button}
        {!active && exit}
      </div>
    );
  }
  return (
    <div className="turn">
      {!active && children}
      {!online && !active ? (
        <>
          <p role="status">Reconnect to reply.</p>
          {controls()}
        </>
      ) : (
        <Recorder {...recorder}>{controls}</Recorder>
      )}
    </div>
  );
}
