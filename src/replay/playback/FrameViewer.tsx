import { Pause, Play, StepBack, StepForward } from "lucide-react";
import type { ReactNode } from "react";
import { shell } from "../../i18n/shell";
import { useI18n } from "../../i18n/useI18n";
import { Button } from "../../ui/Button";
import { Dialog } from "../../ui/Dialog";
import { IconButton } from "../../ui/IconButton";
import { replay } from "../messages";
import { messages } from "./messages";
import type { Player } from "./usePlayer";

type Props = {
  player: Player;
  previous?: number;
  next?: number;
  at?: number;
  reviewed: boolean;
  close: () => void;
  children: ReactNode;
};
export function FrameViewer({ player, previous, next, at, reviewed, close, children }: Props) {
  const { language, format } = useI18n();
  const copy = replay[language];
  const media = messages[language];
  const { playing, seek } = player;
  return (
    <Dialog title={copy.camera} onClose={close}>
      <div className="frame-view">{children}</div>
      {player.failed && <p role="alert">{copy.failed}</p>}
      <div className="frame-controls" dir="ltr">
        <IconButton
          label={media.previous}
          disabled={previous === undefined}
          onClick={() => previous !== undefined && seek(previous)}
        >
          <StepBack />
        </IconButton>
        <IconButton
          label={playing ? copy.pause : copy.play}
          onClick={() => (playing ? player.pause() : void player.play())}
        >
          {playing ? <Pause /> : <Play />}
        </IconButton>
        <IconButton
          label={media.next}
          disabled={next === undefined}
          onClick={() => next !== undefined && seek(next)}
        >
          <StepForward />
        </IconButton>
        <time data-frame={at}>{format.precise(at ?? player.at)}</time>
        {reviewed && <span dir="auto">{media.inReview}</span>}
      </div>
      <div className="actions">
        <Button onClick={close}>{shell[language].done}</Button>
      </div>
    </Dialog>
  );
}
