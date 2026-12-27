import { SlidersHorizontal, Trash2 } from "lucide-react";
import { useEffect, useId, useState } from "react";
import { practice } from "../i18n/practice";
import { useI18n } from "../i18n/useI18n";
import { astra } from "../records/call";
import { IconButton } from "../ui/IconButton";
import { SettingSwitch } from "../ui/SettingSwitch";
import type { State } from "./useRoom";

export type OptionHint = "videoHelp" | "cueHelp";

type Props = { room: State; explain: (hint?: OptionHint) => void };

export function CallHeader({ room, explain }: Props) {
  const { language, format } = useI18n();
  const copy = practice[language];
  const { settings, update, current, launch, videoReview, setReviewVideo } = room;
  const [time, tick] = useState(0);
  const [expanded, expand] = useState(false);
  const options = useId();
  useEffect(() => {
    const timer = setInterval(() => tick(current.current?.session.elapsedMs ?? 0), 500);
    return () => clearInterval(timer);
  }, [current]);
  return (
    <header className="call-header">
      <IconButton label={copy.discardCall} onClick={room.askDiscard} aria-haspopup="dialog">
        <Trash2 />
      </IconButton>
      <strong dir="auto" hidden={expanded}>
        {launch.title}
      </strong>
      <div className="call-actions">
        <span dir="ltr">{format.duration(time)}</span>
        <IconButton
          label={copy.options}
          aria-controls={options}
          aria-expanded={expanded}
          onClick={() => expand(!expanded)}
        >
          <SlidersHorizontal />
        </IconButton>
      </div>
      <fieldset
        className="call-options"
        id={options}
        aria-label={copy.options}
        hidden={!expanded}
        onBlur={() => explain()}
      >
        {expanded && (
          <>
            {settings.reviewer === astra && current.current?.session.cameraAvailable && (
              <SettingSwitch
                explainOnFocus={() => explain("videoHelp")}
                label={copy.video}
                detail={copy.videoHelp}
                checked={videoReview}
                onChange={setReviewVideo}
              />
            )}
            <SettingSwitch
              explainOnFocus={() => explain("cueHelp")}
              label={copy.cue}
              detail={copy.cueHelp}
              checked={settings.liveCue}
              onChange={(liveCue) => update({ liveCue })}
            />
          </>
        )}
      </fieldset>
    </header>
  );
}
