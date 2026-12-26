import { Expand } from "lucide-react";
import { useEffect, useState } from "react";
import { useI18n } from "../../i18n/useI18n";
import { readMedia } from "../../records/archive";
import type { Call, Chunk } from "../../records/call";
import { Button } from "../../ui/Button";
import { IconButton } from "../../ui/IconButton";
import { replay } from "../messages";
import { FrameViewer } from "./FrameViewer";
import { messages } from "./messages";
import type { Player } from "./usePlayer";

const size = 1800;
type Window = { id: string; start: number; list: Chunk[] };

export function cameraFrame(list: Chunk[], at: number, from: number) {
  return list.findLast(
    (f) => f.track === "camera" && f.atMs >= from && f.atMs <= at && at - f.atMs < 310,
  );
}

type Props = { call: Call; player: Player; overview?: boolean };
export function Preview({ call, player, overview }: Props) {
  const { at } = player;
  const [expanded, expand] = useState(false);
  const { language } = useI18n();
  const copy = replay[language];
  const [frames, set] = useState<Window>();
  const [invalid, fail] = useState<Chunk>();
  const start = Math.floor(at / size) * size;
  const range = call.ranges.camera.find(([a, b]) => a <= at && at < b + 90);
  const missing = call.gaps.some((g) => g.track === "camera" && g.startMs <= at && at < g.endMs);
  const visible = !!range && !missing;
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
  const frame = visible && source && range ? cameraFrame(source.list, at, range[0]) : undefined;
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
  const inSequence = (f: Chunk) => {
    if (!range || !current || f.track !== "camera" || f.atMs < range[0] || f.atMs >= range[1])
      return false;
    return !call.gaps.some(
      (g) =>
        g.track === "camera" &&
        g.startMs <= Math.max(f.atMs, current.atMs) &&
        g.endMs > Math.min(f.atMs, current.atMs),
    );
  };
  const nearby = expanded && current && source ? source.list.filter(inSequence) : [];
  const previous = current && nearby.findLast((f) => f.atMs < current.atMs)?.atMs;
  const next = current && nearby.find((f) => f.atMs > current.atMs)?.atMs;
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
