import { useCallback, useEffect, useMemo, useState } from "react";
import type { Span } from "../../desktop";
import type { Call, Take, Turn } from "../../records/call";
import { type Position, Transport } from "./transport";
import { contextMs, turnAudio } from "./turn";

export function usePlayer(call: Call, atMs = 0) {
  const { durationMs } = call;
  const [position, change] = useState<Position>({ at: atMs, playing: false });
  const transport = useMemo(() => new Transport(change), []);
  useEffect(() => {
    const pause = () => {
      if (document.hidden) transport.pause();
    };
    document.addEventListener("visibilitychange", pause);
    return () => {
      document.removeEventListener("visibilitychange", pause);
      transport.pause();
      transport.close();
    };
  }, [transport]);

  const pause = useCallback(() => transport.pause(), [transport]);
  const take = position.take;
  useEffect(() => {
    if (take && !call.takes.some((t) => t.track === take.track)) transport.seek(take.startMs);
  }, [call.takes, take, transport]);
  function seek(ms: number) {
    if (Number.isFinite(ms)) transport.seek(Math.max(0, Math.min(durationMs, Math.floor(ms))));
  }
  function seekTake(ms: number) {
    if (take && Number.isFinite(ms)) {
      transport.seek(Math.max(0, Math.min(take.durationMs, Math.floor(ms))), take);
    }
  }
  function play(span?: Span | Turn, context = contextMs) {
    if (span && "speaker" in span) {
      const { startMs, endMs } = turnAudio(call, span);
      return transport.play(call, [startMs, endMs]);
    }
    if (span) {
      return transport.play(call, [
        Math.max(0, span.startMs - context),
        Math.min(durationMs, span.endMs + context),
      ]);
    }
    const start = take?.startMs ?? (position.at >= durationMs ? 0 : position.at);
    return transport.play(call, [start, durationMs]);
  }
  function original({ startMs, endMs }: Span) {
    const { id, ranges, measures } = call;
    const gaps = call.gaps.filter((g) => g.track === "you");
    return transport.play({ id, measures, gaps, ranges: { ...ranges, partner: [] } }, [
      startMs,
      endMs,
    ]);
  }
  function compare(next: Take) {
    const same = take?.track === next.track;
    if (same && position.playing) return transport.pause();
    const start = same && position.at < next.durationMs ? position.at : 0;
    return transport.play(call, [start, next.durationMs], next);
  }
  const available =
    !!call.ranges.you.length ||
    !!call.ranges.partner.length ||
    (call.video && !!call.ranges.camera.length);
  return { ...position, available, seek, seekTake, play, original, compare, pause };
}

export type Player = ReturnType<typeof usePlayer>;
