import { BookmarkPlus, Pause, Play } from "lucide-react";
import { useI18n } from "../../i18n/useI18n";
import type { Call, Take } from "../../records/call";
import { Button } from "../../ui/Button";
import { IconButton } from "../../ui/IconButton";
import { replay } from "../messages";
import type { Note } from "../timeline/notes";
import { messages } from "./messages";
import { Preview } from "./Preview";
import type { Position } from "./transport";
import type { Player } from "./usePlayer";

function PlaybackNotice({ failed, gap }: Pick<Position, "failed" | "gap">) {
  const { language, format } = useI18n();
  const copy = messages[language];
  if (!failed && !gap) return null;
  const source = gap?.track === "you" ? "you" : gap?.track === "partner" ? "partner" : "take";
  return (
    <p role={failed ? "alert" : "status"}>
      {failed ? replay[language].failed : copy[source]}
      {gap && (
        <>
          {" "}
          <bdi dir="ltr">
            {format.precise(gap.startMs)} – {format.precise(gap.endMs)}
          </bdi>
        </>
      )}
    </p>
  );
}

function TakeLabel({ takes, take }: { takes: Take[]; take: Take }) {
  const { format, language } = useI18n();
  const index = takes
    .filter((t) => t.startMs === take.startMs && t.endMs === take.endMs)
    .findIndex((t) => t.track === take.track);
  return (
    <span className="private-source" role="status">
      {messages[language].privateTake(index < 0 ? "" : format.count(index + 1))}
    </span>
  );
}

export function Bar({
  call,
  player,
  overview,
  notes,
  mark,
}: {
  call: Call;
  player: Player;
  overview: boolean;
  notes: Note[];
  mark: () => void;
}) {
  const { format, language } = useI18n();
  const copy = replay[language];
  const media = messages[language];
  const { at, playing, failed, gap, available, take } = player;
  const seek = take ? player.seekTake : player.seek;
  const duration = take?.durationMs ?? call.durationMs;
  const total = Math.max(duration, 1);
  const clock = take ? format.precise : format.duration;
  const label = take
    ? playing
      ? media.pauseTake
      : media.playTake
    : playing
      ? copy.pause
      : copy.play;
  function toggle() {
    if (playing) player.pause();
    else if (take) void player.compare(take);
    else void player.play();
  }
  return (
    <footer className="replay-bar">
      <PlaybackNotice failed={failed} gap={gap} />
      {overview && call.video && !take && <Preview call={call} player={player} overview />}
      {take && <TakeLabel takes={call.takes} take={take} />}
      <div className="timeline-controls" dir="ltr">
        <IconButton
          label={label}
          disabled={!playing && (!duration || (!take && !available))}
          className="main-play"
          onClick={toggle}
        >
          {playing ? <Pause fill="currentColor" /> : <Play fill="currentColor" />}
        </IconButton>
        <time>{clock(at)}</time>
        <div className="replay-range">
          <div className="play-line" aria-hidden="true">
            <span style={{ width: `${(at / total) * 100}%` }} />
            {!take &&
              notes.map((n) => <i key={n.id} style={{ left: `${(n.startMs / total) * 100}%` }} />)}
          </div>
          <input
            type="range"
            min="0"
            max={total}
            step="1"
            value={at}
            aria-label={take ? media.seekTake : copy.seek}
            disabled={!duration}
            aria-valuetext={format.precise(at)}
            onChange={(event) => seek(event.currentTarget.valueAsNumber)}
            onKeyDown={(event) => {
              const step = take ? (event.shiftKey ? 1000 : 100) : event.shiftKey ? 5000 : 1000;
              const forward = event.key === "ArrowRight" || event.key === "ArrowUp";
              if (forward || event.key === "ArrowLeft" || event.key === "ArrowDown") {
                event.preventDefault();
                seek(at + (forward ? step : -step));
              }
            }}
          />
        </div>
        <time>{clock(duration)}</time>
      </div>
      {take ? (
        <Button variant="link" onClick={() => player.seek(take.startMs)}>
          {media.back}
        </Button>
      ) : (
        <Button variant="link" disabled={!duration} onClick={mark}>
          <BookmarkPlus />
          {copy.mark}
        </Button>
      )}
    </footer>
  );
}
