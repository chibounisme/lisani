import { ChevronDown, Play } from "lucide-react";
import { useI18n } from "../../i18n/useI18n";
import type { Turn } from "../../records/call";
import { Button } from "../../ui/Button";
import { replay } from "../messages";
import type { Selection } from "./notes";
import type { AudioGroup } from "./rows";

type Props = {
  clips: AudioGroup["clips"];
  active?: Turn;
  inspect: (selection: Selection) => void;
};

export function AudioClips({ clips, active, inspect }: Props) {
  const { language, format } = useI18n();
  const copy = replay[language];
  return (
    <li className="exchange" data-speaker="unknown" data-playing={active && clips.includes(active)}>
      <details className="audio-clips">
        <summary className="spoken">
          <time dir="ltr">{format.duration(clips[0].startMs)}</time>
          <span className="speaker">
            {copy.uncaptioned} <ChevronDown />
          </span>
        </summary>
        <div>
          {clips.map((turn) => (
            <span key={turn.id} data-turn={turn.id}>
              <Button
                variant="quiet"
                aria-label={copy.inspect(format.precise(turn.startMs))}
                aria-current={active === turn ? "time" : undefined}
                onClick={() => inspect({ turn, span: turn })}
              >
                <Play />
                <bdi dir="ltr">
                  {format.precise(turn.startMs)} – {format.precise(turn.endMs)}
                </bdi>
              </Button>
            </span>
          ))}
        </div>
      </details>
    </li>
  );
}
