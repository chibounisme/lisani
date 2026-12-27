import { expect, it } from "vitest";
import { chunk, setupJournal, start, tick } from "../../tests/fixtures/journal";
import type { Meter } from "../desktop";
import { overlapMoments, overlaps } from "../insights/speech/overlaps";
import { readRecord } from "./decode/record";
import { recover } from "./recovery";

const { save } = setupJournal();
const speaking: Meter = {
  level: 0.5,
  levels: [],
  speech: true,
  analyzedMs: 20,
  clipping: false,
  recordingId: 1,
  interrupted: false,
};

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

it("saves withdrawal of video access even after the camera has stopped", async () => {
  const { journal } = start();
  journal.authorizeVideo(true);
  await journal.create();
  expect(save.mock.calls.at(-1)?.[0].reviewVideo).toBe(false);
  journal.chunk(chunk(100, 0, "camera"));
  await tick();
  expect(save.mock.calls.at(-1)?.[0].reviewVideo).toBe(true);
  journal.authorizeVideo(false);
  await tick();
  expect(save.mock.calls.at(-1)?.[0]).toMatchObject({ video: true, reviewVideo: false });
  const call = await journal.finish(500, true);
  journal.authorizeVideo(true);
  expect(call).toMatchObject({ video: true, reviewVideo: false });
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
