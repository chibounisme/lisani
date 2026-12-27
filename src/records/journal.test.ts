import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Meter } from "../desktop";
import { overlapMoments, overlaps } from "../insights/speech/overlaps";
import type { LiveChunk } from "../live/session";
import { append, persist } from "./archive";
import { readRecord } from "./decode/record";
import { Journal } from "./journal";
import { recover } from "./recovery";

vi.mock("./archive", () => ({ append: vi.fn(), persist: vi.fn() }));

const media = vi.mocked(append);
const save = vi.mocked(persist);
const tick = (ms = 500) => vi.advanceTimersByTimeAsync(ms);

function start() {
  const trouble = vi.fn();
  const scene = { situation: "Book a table", listener: "Host" };
  return { journal: new Journal({ title: "", scene }, trouble), trouble };
}
function chunk(atMs: number, durationMs: number, track: LiveChunk["track"] = "you"): LiveChunk {
  return { atMs, durationMs, track, data: "data" };
}
function delayed() {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}
const speaking: Meter = {
  level: 0.5,
  levels: [],
  speech: true,
  analyzedMs: 20,
  clipping: false,
  recordingId: 1,
  interrupted: false,
};

beforeEach(() => {
  vi.useFakeTimers();
  media.mockReset().mockResolvedValue(undefined);
  save.mockReset().mockResolvedValue(undefined);
});
afterEach(() => {
  vi.useRealTimers();
});

it("does not queue a save on blur while a new call is still waiting for access", async () => {
  const { journal, trouble } = start();
  save.mockRejectedValueOnce("Disk full");
  const created = journal.create();
  journal.mute(true, 0);
  await expect(created).rejects.toBe("Disk full");
  await tick(1000);
  expect(journal.hasContent).toBe(false);
  expect(save).toHaveBeenCalledTimes(1);
  expect(trouble).not.toHaveBeenCalled();
});

it("waits for the earlier audio before publishing its snapshot, then seals the last batch", async () => {
  const { journal, trouble } = start();
  const first = delayed();
  media.mockReturnValueOnce(first.promise);
  await journal.create();
  expect(save).toHaveBeenCalledWith(expect.objectContaining({ id: journal.id, turns: [] }), true);
  const one = chunk(0, 500);
  journal.chunk(one);
  journal.caption({ speaker: "partner", startMs: 0, endMs: 450, text: "How many?" });
  await tick(499);
  expect(media).not.toHaveBeenCalled();
  await tick(1);
  expect(media).toHaveBeenCalledWith(journal.id, [one]);
  const two = chunk(500, 60);
  journal.chunk(two);
  journal.caption({ speaker: "you", startMs: 510, endMs: 560, text: "Deux", eventId: "2" });
  journal.caption({ speaker: "you", startMs: 510, endMs: 560, text: "Deux", eventId: "2" });
  const closing = journal.finish(650, true);
  await tick(1000);
  expect(save).toHaveBeenCalledTimes(1);
  expect(media).toHaveBeenCalledTimes(1);
  first.resolve();
  const call = await closing;
  expect(save.mock.calls[1]?.[0]).toMatchObject({
    durationMs: 500,
    status: "live",
    turns: [{ text: "How many?" }],
    ranges: { you: [[0, 500]] },
  });
  expect(media.mock.calls[1]?.[1]).toEqual([two]);
  expect(save).toHaveBeenLastCalledWith(call);
  expect(call).toMatchObject({
    durationMs: 650,
    status: "complete",
    turns: [{ text: "How many?" }, { text: "Deux" }],
    ranges: { you: [[0, 560]] },
  });
  expect(trouble).not.toHaveBeenCalled();
});

it("retries only uncommitted batches after disk failure and keeps late media out of a closed call", async () => {
  const { journal, trouble } = start();
  media.mockResolvedValueOnce(undefined).mockRejectedValueOnce("Disk full");
  for (let i = 0; i < 200; i++) journal.chunk(chunk(i * 20, 20));
  await expect(journal.finish(4000, true)).rejects.toThrow("Save failed");
  expect(save).not.toHaveBeenCalled();
  expect(trouble).toHaveBeenCalledTimes(1);
  journal.chunk(chunk(4000, 120));
  journal.caption({ speaker: "you", startMs: 4001, endMs: 4120, text: "Too late" });
  const call = await journal.finish(4000, true);
  expect(media.mock.calls.map(([, batch]) => batch.length)).toEqual([192, 8, 8]);
  expect(media.mock.calls[2]?.[1]).toEqual(media.mock.calls[1]?.[1]);
  expect(call).toMatchObject({ durationMs: 4000, turns: [], ranges: { you: [[0, 4000]] } });
});

it("does not repeat committed media after a failed snapshot and interrupts live autosave once", async () => {
  const { journal, trouble } = start();
  save.mockRejectedValueOnce("Disk full");
  journal.chunk(chunk(0, 500));
  await tick();
  expect(trouble).toHaveBeenCalledTimes(1);
  await tick(2000);
  expect(save).toHaveBeenCalledTimes(1);
  expect((await journal.finish(500, false)).status).toBe("partial");
  expect(media).toHaveBeenCalledTimes(1);
  expect(save).toHaveBeenCalledTimes(2);
});

it("waits for in-flight writes before allowing deletion and cancels buffered work", async () => {
  const { journal } = start();
  const blocked = delayed();
  save.mockReturnValueOnce(blocked.promise);
  journal.chunk(chunk(0, 20));
  await tick();
  journal.chunk(chunk(20, 20));
  const deleted = vi.fn();
  const close = journal.abandon().then(deleted);
  await tick();
  expect(deleted).not.toHaveBeenCalled();
  blocked.resolve();
  await close;
  await tick();
  expect(deleted).toHaveBeenCalledTimes(1);
  expect(media).toHaveBeenCalledTimes(1);
  expect(save).toHaveBeenCalledTimes(1);
});

it("saves an open mute through the last captured frame without marking muted or missing speech", async () => {
  const { journal } = start();
  journal.chunk(chunk(1500, 20));
  journal.level(speaking);
  journal.mute(true, 1520);
  journal.chunk(chunk(1520, 20));
  journal.level({ ...speaking, clipping: true });
  journal.chunk(chunk(1520, 300, "partner"));
  journal.partnerAudio(1520, 1820);
  await tick();
  expect(save.mock.calls[0]?.[0]).toMatchObject({
    speechMs: 20,
    partnerSpeech: [[1520, 1820]],
    measures: [
      { kind: "speech", startMs: 1500, endMs: 1520 },
      { kind: "mute", startMs: 1520, endMs: 1820 },
    ],
  });
  journal.mute(true, 1550);
  journal.mute(false, 2000);
  journal.chunk(chunk(2010, 20));
  journal.level(speaking);
  journal.mute(true, 2030);
  const call = await journal.finish(2250, true);
  expect(call.speechMs).toBe(40);
  expect(call.measures).toEqual([
    { kind: "speech", startMs: 1500, endMs: 1520 },
    { kind: "mute", startMs: 1520, endMs: 2000 },
    { kind: "speech", startMs: 2010, endMs: 2030 },
    { kind: "mute", startMs: 2030, endMs: 2250 },
  ]);
});

it("maps fade observations to archived samples and never bridges silence or interrupted input", async () => {
  const { journal } = start();
  for (let i = 0; i < 10; i++) {
    journal.chunk(chunk(i * 100, 100));
    journal.level({ ...speaking, analyzedMs: (i + 1) * 100 });
  }
  journal.quiet(175, 1075);
  journal.chunk(chunk(1000, 20));
  journal.level({ ...speaking, speech: false });
  journal.chunk(chunk(1020, 20));
  journal.level(speaking);
  journal.chunk(chunk(1040, 20));
  journal.level({ ...speaking, interrupted: true });
  journal.chunk(chunk(1060, 20));
  journal.level({ ...speaking, analyzedMs: null });
  const call = await journal.finish(1200, true);
  expect(call.speechMs).toBe(1020);
  expect(call.measures).toEqual([
    { kind: "speech", startMs: 0, endMs: 1000 },
    { kind: "quiet", startMs: 100, endMs: 1000 },
    { kind: "speech", startMs: 1020, endMs: 1040 },
  ]);
});

it("keeps playout gaps for overlap detection while masking short breaks in the partner's audio", async () => {
  const { journal } = start();
  journal.chunk(chunk(0, 1000, "partner"));
  for (const start of [0, 120, 240, 600, 640, 680, 720, 760, 800])
    journal.partnerAudio(start, start + 40);
  for (let start = 0; start < 1000; start += 20) {
    journal.chunk(chunk(start, 20));
    journal.level(speaking);
  }
  journal.caption({ speaker: "you", startMs: 0, endMs: 1000, text: "Yes" });
  const saved = await journal.finish(1000, true);
  const call = recover(readRecord(saved, saved.id).call);
  expect(overlaps(call)).toEqual([
    { kind: "overlap", startMs: 0, endMs: 280 },
    { kind: "overlap", startMs: 600, endMs: 840 },
  ]);
  expect(overlapMoments(call)).toMatchObject([{ startMs: 600, endMs: 840 }]);
});

it("retains camera gaps separately and marks missing sound as partial", async () => {
  const { journal } = start();
  journal.authorizeVideo(true);
  journal.chunk(chunk(100, 0, "camera"));
  journal.chunk(chunk(180, 0, "camera"));
  journal.gap({ track: "camera", startMs: 181, endMs: 400, reason: "camera" });
  const call = await journal.finish(410, true);
  expect(call).toMatchObject({
    status: "complete",
    video: true,
    reviewVideo: true,
    ranges: { camera: [[100, 181]] },
    gaps: [{ track: "camera", startMs: 181, endMs: 400 }],
  });
  const other = start().journal;
  other.gap({ track: "partner", startMs: 0, endMs: 600, reason: "disconnect" });
  expect(await other.finish(400, true)).toMatchObject({ status: "partial", durationMs: 600 });
});
