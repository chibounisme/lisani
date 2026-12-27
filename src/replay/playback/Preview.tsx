import { Expand } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useI18n } from "../../i18n/useI18n";
import { readMedia } from "../../records/archive";
import type { Call, Chunk } from "../../records/call";
import { Button } from "../../ui/Button";
import { IconButton } from "../../ui/IconButton";
import { replay } from "../messages";
import { FrameViewer } from "./FrameViewer";
import { adjacentFrames, cameraBreaks, cameraFrame, cameraRange } from "./frames";
import { messages } from "./messages";
import type { Player } from "./usePlayer";

const size = 1800;
type Window = { id: string; start: number; list: Chunk[] };

export { cameraFrame };

type Props = { call: Call; player: Player; overview?: boolean };
export function Preview({ call, player, overview }: Props) {
  const { at } = player;
  const [expanded, expand] = useState(false);
  const { language } = useI18n();
  const copy = replay[language];
  const [frames, set] = useState<Window>();
  const [invalid, fail] = useState<Chunk>();
  const start = Math.floor(at / size) * size;
  const breaks = useMemo(() => cameraBreaks(call.gaps, call.measures), [call.gaps, call.measures]);
  const range = cameraRange(call.ranges.camera, at, breaks);
  const missing = call.gaps.some((g) => g.track === "camera" && g.startMs <= at && at < g.endMs);
  const visible = !!range;
  useEffect(() => {
    if (!visible) return;
    let current = true;
    const load = (list: Chunk[]) => {
      if (current) set({ id: call.id, start, list });
    };
    void readMedia(call.id, Math.max(0, start - 320), start + size * 2, "camera").then(load, () =>
      load([]),
    );
    return () => {
      current = false;
    };
  }, [call.id, start, visible]);
  const source = frames?.id === call.id ? frames : undefined;
  const frame = source && range ? cameraFrame(source.list, at, ...range) : undefined;
  const loading = visible && source?.start !== start;
  const current = frame !== invalid ? frame : undefined;
  const media = messages[language];
  const image = current ? (
    <img
      alt={copy.camera}
      src={`data:image/jpeg;base64,${current.data}`}
      onError={() => fail(current)}
    />
  ) : (
    <p>{loading ? copy.loading : missing || visible ? media.frame : copy.noCamera}</p>
  );
  const first = call.ranges.camera.find(([a]) => a > at) ?? call.ranges.camera[0];
  const { previous, next } =
    expanded && current && source && range ? adjacentFrames(source.list, current, range) : {};
  return (
    <>
      <div className="replay-video">
        {image}
        {current ? (
          <IconButton
            className="expand-replay"
            label={media.enlarge}
            onClick={() => {
              player.seek(current.atMs);
              expand(true);
            }}
          >
            <Expand />
          </IconButton>
        ) : overview && !player.playing && !visible && first && first[0] !== at ? (
          <Button variant="link" onClick={() => player.seek(first[0])}>
            {media.firstVideo}
          </Button>
        ) : null}
      </div>
      {expanded && (
        <FrameViewer
          player={player}
          at={current?.atMs}
          previous={previous}
          next={next}
          reviewed={!!current && !!call.review?.videoFrames.includes(current.atMs)}
          close={() => {
            player.pause();
            expand(false);
          }}
        >
          {image}
        </FrameViewer>
      )}
    </>
  );
}
