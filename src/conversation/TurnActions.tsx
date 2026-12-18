import { Settings } from "lucide-react";
import type { ComponentProps, ReactNode, Ref } from "react";
import { callMessages } from "../i18n/conversation";
import { useI18n } from "../i18n/useI18n";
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
  const { language } = useI18n();
  const copy = callMessages[language];
  function controls(button?: ReactNode) {
    return (
      <div className="call-controls">
        {!active && (
          <IconButton label={copy.settings} ref={settingsButton} onClick={openSettings}>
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
          <p role="status">{copy.reconnectReply}</p>
          {controls()}
        </>
      ) : (
        <Recorder {...recorder}>{controls}</Recorder>
      )}
    </div>
  );
}
