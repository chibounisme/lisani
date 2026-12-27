import type { Delivery } from "../../src/desktop";
import type { Call, Chunk, Outline, Range, Track } from "../../src/records/call";

type Entry = {
  meta: Call;
  summary: Outline;
  chunks: Chunk[];
  trimmed: Set<Track>;
};
type Args = {
  id: string;
  startMs: number;
  endMs: number;
  track: Track;
  meta: Call;
  summary: Outline;
  chunks: Chunk[];
  confirmed?: boolean;
};

function recovered(entry: Entry) {
  const recoveredRanges: Record<string, Range[]> = {};
  const recoveredCameraMs: number[] = [];
  let recoveredDurationMs = 0;
  for (const { track, atMs, durationMs } of entry.chunks) {
    const end = atMs + Math.max(1, durationMs);
    if (!track.startsWith("retry-")) recoveredDurationMs = Math.max(recoveredDurationMs, end);
    if (track === "camera") {
      recoveredCameraMs.push(atMs);
      continue;
    }
    recoveredRanges[track] ??= [];
    const ranges = recoveredRanges[track];
    const last = ranges.at(-1);
    if (last && last[1] >= atMs) last[1] = Math.max(last[1], end);
    else ranges.push([atMs, end]);
  }
  return {
    recoveredDurationMs,
    recoveredRanges,
    recoveredCameraMs,
    trimmedTracks: [...entry.trimmed],
  };
}

function measure(entry: Entry, startMs: number, endMs: number): Delivery {
  const spanMs = endMs - startMs;
  const audio = recovered(entry).recoveredRanges.you;
  if (spanMs < 200 || spanMs > 120000 || !audio?.some(([a, b]) => a <= startMs && b >= endMs))
    throw new Error("Incomplete recording.");
  const points = entry.meta.measures.filter((m) => m.startMs < endMs && m.endMs > startMs);
  const speechMs = points
    .filter((m) => m.kind === "speech")
    .reduce((sum, m) => sum + Math.min(endMs, m.endMs) - Math.max(startMs, m.startMs), 0);
  const gaps = points
    .filter((m) => m.kind === "pause")
    .map((m) => ({
      startMs: Math.max(0, m.startMs - startMs),
      endMs: Math.min(spanMs, m.endMs - startMs),
    }));
  const signal = points.some((m) => m.kind === "clipping")
    ? "clipping"
    : points.some((m) => m.kind === "quiet")
      ? "quiet"
      : speechMs
        ? "usable"
        : "noSpeech";
  return {
    signal,
    spanMs,
    speechMs,
    pitchChange: null,
    gaps,
    ending: null,
  };
}

function addChunks(entry: Entry, batch: Chunk[]) {
  if (!batch.length || batch.length > 256) throw new Error("Invalid batch.");
  const merged = new Map(entry.chunks.map((c) => [`${c.track}/${c.atMs}`, c]));
  let bytes = 0;
  for (const c of batch) {
    const key = `${c.track}/${c.atMs}`;
    const previous = merged.get(key);
    const raw = Buffer.from(c.data, "base64");
    bytes += raw.length;
    if (previous && (previous.durationMs !== c.durationMs || previous.data !== c.data))
      throw new Error("Conflicting recording.");
    if (
      bytes > 8 * 1024 * 1024 ||
      entry.trimmed.has(c.track) ||
      c.atMs < 0 ||
      c.durationMs < 0 ||
      c.durationMs > 120000 ||
      !Number.isSafeInteger(c.atMs) ||
      !Number.isSafeInteger(c.durationMs) ||
      raw.toString("base64") !== c.data
    )
      throw new Error("Invalid recording.");
    if (c.track === "camera") {
      if (
        raw.length < 5 ||
        raw.length > 256 * 1024 ||
        raw.readUInt16BE(0) !== 0xffd8 ||
        raw.readUInt16BE(raw.length - 2) !== 0xffd9
      )
        throw new Error("Invalid camera data.");
    } else if (
      !c.durationMs ||
      !raw.length ||
      raw.length % 2 ||
      Math.abs(c.durationMs * 32 - raw.length) >= 32
    )
      throw new Error("Invalid PCM.");
    merged.set(key, c);
  }
  entry.chunks = [...merged.values()].sort(
    (a, b) => a.atMs - b.atMs || a.track.localeCompare(b.track),
  );
}

// The page owns one archive. An in-memory binding survives reloads without storage quotas.
export function archiveBridge() {
  const calls = new Map<string, Entry>();
  const deleted = new Set<string>();
  function remove(id: string) {
    if (!calls.delete(id)) return;
    deleted.add(id);
    for (const [key, item] of calls) if (item.meta.parentId === id) remove(key);
  }
  return (command: string, args: Args) => {
    const { id, meta, summary, track, startMs, endMs } = args;
    if (
      ["archive_clear", "archive_remove", "archive_trim"].includes(command) &&
      args.confirmed !== true
    )
      throw new Error("Confirm deletion.");
    if (command === "archive_clear") {
      for (const key of calls.keys()) remove(key);
      return;
    }
    if (command === "archive_remove") return remove(id);
    if (command === "usage_links")
      return Array.from(calls.values())
        .filter(({ meta }) => meta.status !== "live" && meta.usageId)
        .map(({ meta }) => ({ root: meta.usageId, id: meta.id }));
    if (command === "archive_list")
      return [...calls.values()]
        .reverse()
        .map((entry) => ({
          ...entry.summary,
          recoveredDurationMs: recovered(entry).recoveredDurationMs,
        }))
        .sort((a, b) => b.createdMs - a.createdMs);
    if (command === "archive_create" || command === "archive_update") {
      if (
        !id ||
        id !== meta.id ||
        id !== summary.id ||
        meta.createdMs !== summary.createdMs ||
        summary.parentId !== meta.parentId ||
        (meta.parentId && !calls.has(meta.parentId))
      )
        throw new Error("Invalid call.");
      if (command === "archive_create") {
        if (calls.has(id) || deleted.has(id)) throw new Error("Duplicate call.");
        calls.set(id, { meta, summary, chunks: [], trimmed: new Set() });
        return;
      }
    }
    const entry = calls.get(id);
    if (!entry) throw new Error("No saved call.");
    switch (command) {
      case "archive_open":
        return { ...entry.meta, ...recovered(entry) };
      case "archive_update":
        if (meta.createdMs !== entry.meta.createdMs || meta.parentId !== entry.meta.parentId)
          throw new Error("Invalid update.");
        entry.meta = meta;
        entry.summary = summary;
        return;
      case "archive_append":
        return addChunks(entry, args.chunks);
      case "archive_media":
        if (startMs < 0 || endMs <= startMs) throw new Error("Invalid window.");
        return entry.chunks.filter(
          (c) =>
            (!track || c.track === track) &&
            c.atMs < endMs &&
            c.atMs + Math.max(1, c.durationMs) > startMs,
        );
      case "archive_trim":
        if (track !== "camera" && !track.startsWith("retry-")) throw new Error("Invalid track.");
        entry.trimmed.add(track);
        entry.chunks = entry.chunks.filter((c) => c.track !== track);
        return;
      case "measure_span":
        return measure(entry, startMs, endMs);
      default:
        throw new Error("Unexpected archive command.");
    }
  };
}
