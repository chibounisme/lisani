import { invoke } from "@tauri-apps/api/core";
import { afterEach, expect, test, vi } from "vitest";
import { ConversationClient, type Reply } from "./api";
import { Listening } from "./listening";
import { readPartner, setupFor } from "./partners";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));
vi.mock("../live/offer", () => ({
  createConnection: () => ({
    createDataChannel: () => channel,
    addTrack() {},
    close() {},
  }),
  connect: async () => performance.now(),
}));
vi.mock("../live/media", () => ({
  ClipStream: class {
    destination = { stream: { getAudioTracks: () => [{}] } };
    resume() {}
    feed() {
      return {
        duration: 0,
        videoMs: 0,
        push() {
          this.duration += 20;
          sent++;
        },
        stop() {},
        evidence: () => [],
      };
    }
    close() {}
  },
}));

const channel = {
  readyState: "open",
  onmessage: (_event: { data: string }) => {},
  send(raw: string) {
    const message = JSON.parse(raw);
    if (message.type === "session.close") emit({ type: "session.closed" });
    if (message.content?.startsWith("Open")) transcript("output", 0, 100, "Which day?");
  },
};
function emit(data: object) {
  channel.onmessage({ data: JSON.stringify(data) });
}
function transcript(kind: "input" | "output", start: number, end: number, delta: string) {
  emit({ type: `session.${kind}_transcript.delta`, start_ms: start, end_ms: end, delta });
}
let sent = 0;
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

async function call(duringOpening = false) {
  vi.useFakeTimers();
  vi.stubGlobal("window", new EventTarget());
  vi.stubGlobal(
    "Audio",
    class {
      pause() {}
    },
  );
  vi.stubGlobal("document", { hasFocus: () => true, querySelector: () => null });
  vi.stubGlobal("navigator", { onLine: true });
  sent = 0;
  let recording = false;
  let recordingId = 0;
  let clip = 0;
  let throughMs = 0;
  const issues = vi.fn();
  const results: Reply[] = [];
  vi.mocked(invoke).mockImplementation(async (command, args) => {
    switch (command) {
      case "begin_conversation":
        return 5;
      case "start_recording":
        if (recording) throw new Error("Duplicate recording");
        recording = true;
        recordingId++;
        throughMs = 0;
        return "Mic";
      case "cancel_recording":
        recording = false;
        return;
      case "meter":
        if (!recording) throw new Error("Mic off");
        return {
          recordingId,
          speech: true,
          analyzedMs: performance.now(),
          live: { audio: "AAA=", frames: [] },
        };
      case "finish_recording": {
        const { live } = args as {
          live: { liveId: number; recordingId: number; throughMs: number };
        };
        expect(live.liveId).toBe(5);
        expect(live.recordingId).toBe(recordingId);
        const durationMs = live.throughMs - throughMs;
        expect(durationMs).toBeGreaterThan(0);
        throughMs = live.throughMs;
        return { id: ++clip, durationMs, interrupted: false };
      }
      case "live_media":
        return { frames: [] };
      case "end_conversation":
        if (recording) throw "Finish the current turn first.";
        return;
      default:
        throw new Error(command);
    }
  });
  const client = new ConversationClient(setupFor(readPartner({ provider: "openai" }), "en", 1), {
    listener: "Receptionist",
    situation: "Move an appointment",
  });
  const opening = client.reply({ kind: "opening" });
  await vi.advanceTimersByTimeAsync(duringOpening ? 50 : 1200);
  if (!duringOpening) expect(await opening).toMatchObject({ text: "Which day?" });
  const listen = async () => {
    const run = new Listening(client, {
      problem: issues,
      update: () => {},
      take: async ({ id }) => {
        const reply = await client.reply({ kind: "audio", id });
        if (reply) results.push(reply);
      },
    });
    await run.start(null);
    return run;
  };
  return { listen, client, issues, results, opening };
}

test("an immediate answer reaches the partner while the opening is still playing", async () => {
  const { listen, client, issues, results, opening } = await call(true);
  await listen();
  await vi.advanceTimersByTimeAsync(600);
  transcript("input", 150, 510, "Thursday.");
  transcript("output", 650, 940, "What time?");
  await vi.advanceTimersByTimeAsync(1800);
  expect(await opening).toMatchObject({ text: "Which day?" });
  expect(issues).not.toHaveBeenCalled();
  expect(results[0]?.text).toBe("What time?");
  expect(results[0]?.segments?.[0]?.text).toBe("Thursday.");
  await client.close();
});

test("a reply does not stop the input or require another microphone start", async () => {
  const { listen, client, issues, results } = await call();
  const run = await listen();
  await vi.advanceTimersByTimeAsync(1000);
  transcript("input", 1300, 1980, "Thursday.");
  transcript("output", 2200, 2450, "What time?");
  const before = sent;
  await vi.advanceTimersByTimeAsync(750);
  expect(sent - before).toBe(30);
  transcript("input", 2430, 2800, "At ten.");
  await vi.advanceTimersByTimeAsync(250);
  transcript("output", 3200, 3600, "See you then.");
  await vi.advanceTimersByTimeAsync(1600);
  expect(issues).not.toHaveBeenCalled();
  expect(results.map((r) => r.text)).toEqual(["What time?", "See you then."]);
  expect(results.map((r) => r.segments?.[0]?.text)).toEqual(["Thursday.", "At ten."]);
  expect(vi.mocked(invoke).mock.calls.filter(([name]) => name === "start_recording")).toHaveLength(
    1,
  );
  await run.stop();
  const last = sent;
  await vi.advanceTimersByTimeAsync(500);
  expect(sent).toBe(last);
  await client.close();
});

test("muting and unmuting during a reply lets the caller interrupt", async () => {
  const { listen, client, issues, results } = await call();
  const run = await listen();
  await vi.advanceTimersByTimeAsync(1000);
  transcript("input", 1300, 2000, "Thursday.");
  transcript("output", 2200, 2600, "Sure.");
  await vi.advanceTimersByTimeAsync(500);
  await run.stop();
  const before = sent;
  const next = await listen();
  await vi.advanceTimersByTimeAsync(500);
  transcript("input", 2750, 3050, "At ten.");
  transcript("output", 2600, 2740, " When?");
  transcript("output", 3200, 3600, "See you then.");
  await vi.advanceTimersByTimeAsync(1500);
  expect(issues).not.toHaveBeenCalled();
  expect(sent).toBeGreaterThan(before);
  expect(results.map((reply) => reply.text)).toEqual(["Sure. When?", "See you then."]);
  expect(results[1]?.segments?.[0]?.text).toBe("At ten.");
  await next.stop();
  await client.close();
});

test("closing an active call releases capture before ending the native session", async () => {
  const { listen, client, issues } = await call();
  await listen();
  await client.close();
  await vi.advanceTimersByTimeAsync(100);
  expect(issues).not.toHaveBeenCalled();
  expect(
    vi
      .mocked(invoke)
      .mock.calls.slice(-2)
      .map(([name]) => name),
  ).toEqual(["cancel_recording", "end_conversation"]);
});
