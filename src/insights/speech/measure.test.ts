import { invoke } from "@tauri-apps/api/core";
import { afterEach, expect, it, vi } from "vitest";
import { conversation } from "../../../tests/fixtures/conversation";
import type { Delivery } from "../../desktop";
import { cached, remember } from "../../records/archive";
import type { Call } from "../../records/call";
import { outline } from "../../records/summary";
import { analyze, completeCall } from "../review/run";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));
afterEach(() => vi.resetAllMocks());

function speech(spanMs: number): Delivery {
  return { signal: "usable", spanMs, speechMs: spanMs, gaps: [], pitchChange: null, ending: null };
}

function measureSpeech() {
  vi.mocked(invoke).mockImplementation(async (name, args) => {
    if (name !== "measure_span") return;
    const { startMs, endMs } = args as { startMs: number; endMs: number };
    return speech(endMs - startMs);
  });
}

async function review(call: Call) {
  remember(call);
  await analyze(call.id);
  const result = cached(call.id);
  if (!result) throw new Error("Missing call");
  return result;
}

it("keeps clear stretches around partner speech, mute, mic distortion, gaps and playback", async () => {
  const call = conversation();
  call.measured = [];
  call.partnerSpeech = [
    [1000, 1060],
    [14800, 15000],
  ];
  call.playbackMatches = [[4100, 4500]];
  call.gaps = [{ track: "partner", startMs: 12000, endMs: 12300, reason: "missing" }];
  call.measures.push(
    { kind: "clipping", startMs: 3000, endMs: 3100 },
    { kind: "mute", startMs: 5500, endMs: 6000 },
  );
  const reply = call.turns[3];
  if (reply) reply.text = "";
  measureSpeech();
  const result = await review(call);
  expect(result.measured.map((m) => [m.turnId, m.startMs, m.endMs])).toEqual([
    ["first", 1060, 3000],
    ["first", 3100, 4100],
    ["first", 4500, 5500],
    ["first", 6000, 7000],
    ["second", 9000, 12000],
    ["second", 12300, 14800],
  ]);
  expect(outline(result).delivery).toMatchObject({ spanMs: 10440, speechMs: 10440 });
});

it("retries a missing measurement without losing a saved reading or its replay anchor", async () => {
  const call = conversation();
  call.measured.shift();
  const saved = structuredClone(call.measured);
  vi.mocked(invoke).mockImplementation(async (name) => {
    if (name === "measure_span") return speech(6000);
  });
  const result = await review(call);
  expect(result.measured).toEqual([
    { turnId: "first", startMs: 1000, endMs: 7000, delivery: speech(6000) },
    ...saved,
  ]);
  expect(outline(result).delivery).toMatchObject({ pauses: 1, atMs: 11400, spanMs: 11200 });
});

it("fills a hole inside a reply without replacing the measured portion or losing a saved pause", async () => {
  const call = conversation();
  const saved = call.measured[1];
  if (!saved) throw new Error("Missing reply");
  saved.startMs = 9500;
  measureSpeech();
  const result = await review(call);
  expect(outline(result).delivery).toMatchObject({ spanMs: 10900, pauses: 1, atMs: 11900 });
  expect(result.measured).toContainEqual(saved);
});

it("counts speech between distant caption fragments once and withholds incomplete word counts", async () => {
  const call = conversation();
  call.measured = [];
  call.turns = [
    {
      speaker: "you",
      id: "answer",
      startMs: 1000,
      endMs: 16000,
      text: "I can return when the meeting ends today",
      fragments: [
        { startMs: 1000, endMs: 2000, text: "I can return" },
        { startMs: 15000, endMs: 16000, text: " when the meeting ends today" },
      ],
    },
  ];
  call.measures = [{ kind: "speech", startMs: 1000, endMs: 16000 }];
  measureSpeech();
  await completeCall(call);
  const result = cached(call.id);
  if (!result) throw new Error("Missing call");
  expect(result.turns.map((t) => t.text)).toEqual([call.turns[0]?.text, ""]);
  expect(result.measured.reduce((n, m) => n + m.delivery.speechMs, 0)).toBe(15000);
  expect(outline(result).delivery).toEqual({
    spanMs: 15000,
    speechMs: 15000,
    atMs: 1000,
    pauses: 0,
  });
});

it("does not double count overlapping saved readings or attach a reading to the other speaker", () => {
  const call = conversation();
  call.turns.push({ speaker: "you", id: "missing-2400", startMs: 2400, endMs: 6000, text: "" });
  call.measured.unshift(
    { turnId: "initial", startMs: 0, endMs: 900, delivery: speech(900) },
    { turnId: "missing-2400", startMs: 2400, endMs: 6000, delivery: speech(3600) },
    { turnId: "second", startMs: 7000, endMs: 8000, delivery: speech(1000) },
  );
  expect(outline(call).delivery).toEqual({ spanMs: 10400, speechMs: 8400, pauses: 1, atMs: 11400 });
});

it.each([
  ["English", "I can return when the meeting ends today."],
  ["Arabic", "يمكنني العودة إلى المنزل اليوم بعد انتهاء الاجتماع."],
])("counts one complete long reply once for pace in %s", async (language, line) => {
  const call = conversation();
  call.language = language;
  call.durationMs = 151000;
  call.ranges.you = [[1000, 151000]];
  call.turns = [
    {
      speaker: "you",
      id: "long",
      startMs: 1000,
      endMs: 151000,
      text: `${line} `.repeat(25).trim(),
    },
  ];
  call.measured = [];
  call.measures = [{ kind: "speech", startMs: 1000, endMs: 151000 }];
  measureSpeech();
  const result = await review(call);
  expect(outline(result).delivery?.pace).toEqual({ words: 200, spanMs: 150000, atMs: 1000 });
  result.measured.pop();
  expect(outline(result).delivery?.pace).toBeUndefined();
});

it("keeps a pause across the two-minute boundary inside one native measurement", async () => {
  const call = conversation();
  call.durationMs = 150000;
  call.ranges.you = [[0, 150000]];
  call.turns = [
    {
      speaker: "you",
      id: "long",
      startMs: 0,
      endMs: 150000,
      text: "I have a question about our trip this year.",
    },
  ];
  call.measured = [];
  call.measures = [
    { kind: "speech", startMs: 0, endMs: 119600 },
    { kind: "speech", startMs: 120400, endMs: 150000 },
  ];
  vi.mocked(invoke).mockImplementation(async (name, args) => {
    if (name !== "measure_span") return;
    const { startMs, endMs } = args as { startMs: number; endMs: number };
    if (endMs - startMs > 120000) throw "error.timing";
    const d = speech(endMs - startMs);
    if (startMs < 119600 && endMs > 120400) {
      d.speechMs -= 800;
      d.gaps.push({ startMs: 119600 - startMs, endMs: 120400 - startMs });
    } else if (endMs === 120000 || startMs === 120000) {
      d.speechMs -= 400;
      d.spanMs -= 400;
    }
    return d;
  });
  const result = await review(call);
  expect(outline(result).delivery).toMatchObject({
    pauses: 1,
    spanMs: 150000,
    speechMs: 149200,
    atMs: 119600,
  });
  expect(result.moments).toContainEqual({
    id: "pause-119600-120400",
    kind: "pause",
    turnId: "long",
    startMs: 119600,
    endMs: 120400,
  });
});
