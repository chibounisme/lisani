import { invoke } from "@tauri-apps/api/core";
import { afterEach, expect, it, vi } from "vitest";
import { deferred } from "../../../../tests/support/deferred";
import { cached } from "../../../records/archive";
import { astra, blankCall, type Call } from "../../../records/call";
import { readRecord } from "../../../records/decode/record";
import { recover } from "../../../records/recovery";
import { correct } from "../../review/corrections";
import { cancelReview, completeCall } from "../../review/run";
import { possibleOverlap } from "../uncaptioned";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));
afterEach(() => vi.resetAllMocks());
const options = { model: astra, language: "en", revision: 1, video: false } as const;
const requests = () => vi.mocked(invoke).mock.calls.filter(([cmd]) => cmd === "review_call");
function fixture(mixed = false, duration = 1000) {
  const call = blankCall({ title: "", scene: { listener: "Friend", situation: "Talk" } });
  const endMs = duration + 500;
  call.status = "complete";
  call.durationMs = endMs + 1600;
  call.partnerSpeech = [[300, endMs]];
  call.ranges = { you: [[0, call.durationMs]], partner: [[0, call.durationMs]], camera: [] };
  call.turns = [{ id: "p", speaker: "partner", text: "Would Thursday work?", startMs: 300, endMs }];
  call.measures = [{ kind: "speech", startMs: 500, endMs }];
  call.speechMs = duration;
  const played = (i: number) =>
    Math.round(5300 * Math.sin(i / 29 + Math.sin(i / 713) * 12) + 1500 * Math.cos(i / 7));
  const media = (track: string) => {
    const pcm = Buffer.alloc(call.durationMs * 32);
    for (let i = 0; i < pcm.length / 2; i++) {
      const voice =
        mixed && i > endMs * 16 - 340 && i < endMs * 16 - 200 ? 65 * Math.sin(i / 7) : 0;
      const sample = track === "partner" ? played(i) : Math.round(played(i - 1540) / 5 + voice);
      pcm.writeInt16LE(sample, i * 2);
    }
    return [{ track, data: pcm.toString("base64"), durationMs: call.durationMs, atMs: 0 }];
  };
  vi.mocked(invoke).mockImplementation(async (name, args) => {
    if (name === "archive_media") return media(Reflect.get(args as object, "track"));
    if (name === "review_call") {
      const rating = { turnId: "answer", rating: "yes", reason: "You settled the date." };
      return {
        findings: [],
        videoFrames: [],
        audioRanges: [[0, call.durationMs]],
        language: "English",
        complete: true,
        goal: rating,
        clarity: rating,
        relevance: rating,
      };
    }
  });
  return call;
}
function answer(call: Call) {
  call.turns.push({
    id: "answer",
    speaker: "you",
    startMs: call.durationMs - 900,
    endMs: call.durationMs - 120,
    text: "Thursday works.",
  });
}
it("a delayed recording of the partner alone never starts a paid review, even after reopening", async () => {
  const call = fixture();
  await completeCall(call, options);
  const saved = cached(call.id);
  if (!saved) throw new Error("Missing call");
  expect(saved.turns).toEqual(call.turns);
  expect(saved.review).toBeUndefined();
  expect(saved.playbackMatches).toEqual([[500, 1500]]);
  expect(saved.ranges).toEqual(call.ranges);
  expect(saved.speechMs).toBe(0);
  expect(requests()).toHaveLength(0);
  const restored = recover(readRecord(saved, call.id).call);
  expect(restored.turns).toEqual(call.turns);
  expect(restored.playbackMatches).toEqual(saved.playbackMatches);
  expect(vi.mocked(invoke).mock.calls.some(([cmd]) => cmd === "archive_trim")).toBe(false);
});
it("preserves words and their timing, removing only the synthetic echo interval", async () => {
  const call = fixture(false, 6050);
  answer(call);
  await completeCall(call, options);
  const saved = cached(call.id);
  expect(saved?.turns).toEqual(call.turns);
  expect(saved?.review?.state).toBe("complete");
  expect(saved?.playbackMatches).toEqual([[500, 6550]]);
  const [, args] = requests()[0] ?? [];
  const data = Reflect.get(args as object, "request");
  expect(data.turns).toEqual(call.turns);
  expect(data.complete).toBe(true);
  expect(data).not.toHaveProperty("playbackMatches");
  expect(JSON.stringify(data)).not.toContain("base64");
});
it.each(["mixed", "clipping", "missing", "unreadable"] as const)(
  "a %s recording keeps the uncertain interval and withholds overall claims",
  async (failure) => {
    const call = fixture(failure === "mixed", 6350);
    answer(call);
    if (failure === "clipping") call.measures.push({ kind: "clipping", startMs: 800, endMs: 820 });
    if (failure === "missing")
      call.ranges.partner = [
        [0, 3800],
        [3880, call.durationMs],
      ];
    if (failure === "unreadable") {
      const original = vi.mocked(invoke).getMockImplementation();
      vi.mocked(invoke).mockImplementation(async (cmd, args) => {
        if (cmd === "archive_media") throw new Error("Cannot read");
        return original?.(cmd, args);
      });
    }
    await completeCall(call, options);
    const saved = cached(call.id);
    if (!saved) throw new Error("Missing call");
    const blank = saved.turns.find((t) => !t.text);
    expect(blank).toMatchObject({ startMs: 500, endMs: 6850 });
    expect(possibleOverlap(saved, blank)).toBe(true);
    expect(saved.review?.state).toBe("partial");
    expect(saved.review?.goal).toBeUndefined();
    expect(saved.playbackMatches).toBeUndefined();
  },
);
it("never drops a real caption that overlaps playback", async () => {
  const call = fixture();
  call.turns.push({ id: "a", speaker: "you", text: "No!", startMs: 500, endMs: 1500 });
  await completeCall(call, options);
  expect(cached(call.id)?.turns).toEqual(call.turns);
  expect(cached(call.id)?.playbackMatches).toBeUndefined();
});
it("stopping review during a reference read keeps local echo checks and skips the upload", async () => {
  const call = fixture();
  answer(call);
  const original = vi.mocked(invoke).getMockImplementation();
  const reading = deferred<void>();
  const wait = deferred<void>();
  vi.mocked(invoke).mockImplementation(async (cmd, args) => {
    if (cmd === "archive_media") {
      reading.resolve();
      await wait.promise;
    }
    return original?.(cmd, args);
  });
  const pending = completeCall(call, options);
  await reading.promise;
  cancelReview(call.id);
  wait.resolve();
  await pending;
  expect(requests()).toHaveLength(0);
  expect(cached(call.id)?.review?.state).toBe("cancelled");
  expect(cached(call.id)?.turns).toEqual(call.turns);
  expect(cached(call.id)?.playbackMatches).toEqual([[500, 1500]]);
  expect(cached(call.id)?.ranges).toEqual(call.ranges);
});
it.each(["archive_media", "measure_span"])(
  "a correction during %s protects that reply from a pending playback exclusion",
  async (step) => {
    const call = fixture();
    answer(call);
    const original = vi.mocked(invoke).getMockImplementation();
    const waiting = deferred<void>();
    const resume = deferred<void>();
    vi.mocked(invoke).mockImplementation(async (cmd, args) => {
      if (cmd === step) {
        waiting.resolve();
        await resume.promise;
      }
      return original?.(cmd, args);
    });
    const task = completeCall(call, options);
    await waiting.promise;
    const blank = cached(call.id)?.turns.find((t) => !t.text);
    if (!blank) throw new Error("Missing overlap");
    await correct(call.id, blank, "Wait.");
    resume.resolve();
    await task;
    const result = cached(call.id);
    expect(requests()).toHaveLength(0);
    expect(result?.review?.state).toBe("stale");
    expect(result?.turns.find((t) => t.id === blank.id)?.text).toBe("Wait.");
    expect(result?.playbackMatches).toBeUndefined();
    expect(result?.speechMs).toBe(call.speechMs);
  },
);
