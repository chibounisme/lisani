import { invoke } from "@tauri-apps/api/core";
import { afterEach, expect, test, vi } from "vitest";
import { deferred } from "../../tests/support/deferred";
import { setupFor } from "../conversation/partners";
import { createConnection, offer } from "./offer";
import { type LiveChunk, LiveSession } from "./session";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));
vi.mock("./offer", () => ({ createConnection: vi.fn(), offer: vi.fn() }));
vi.mock("./media", () => ({
  ClipStream: class {
    context = { currentTime: 0 };
    destination = { stream: { getAudioTracks: () => [{}] } };
    resume() {}
    feed() {
      return { push: vi.fn(), stop: vi.fn() };
    }
    close() {}
  },
}));

afterEach(() => {
  vi.useRealTimers();
  vi.resetAllMocks();
  vi.unstubAllGlobals();
});

const pcm = (ms: number, value = 1) => btoa(String.fromCharCode(value).repeat(ms * 32));

function call(eagerness = "low") {
  vi.useFakeTimers();
  vi.stubGlobal("window", new EventTarget());
  vi.stubGlobal("document", { hasFocus: () => true, hidden: false });
  vi.stubGlobal("navigator", { onLine: true });
  class Audio {
    pause() {}
  }
  vi.stubGlobal("Audio", Audio);
  const channel = {
    readyState: "open",
    onmessage: (_event: { data: string }) => {},
    onclose: () => {},
    send: vi.fn<(data: string) => void>(),
  };
  const emit = (type: string, fields: object = {}) =>
    channel.onmessage({ data: JSON.stringify({ type, ...fields }) });
  const close = vi.fn();
  const peer = {
    close,
    addTrack: vi.fn(),
    createDataChannel: () => channel,
    setRemoteDescription: async () =>
      emit("session.started", {
        session: {
          model: "gpt-live-1.2",
          speech_eagerness: eagerness,
          audio: { output: { voice: "marin" } },
        },
      }),
  };
  vi.mocked(createConnection).mockReturnValue(peer as unknown as RTCPeerConnection);
  vi.mocked(offer).mockResolvedValue({ sdp: "ok", video: false, usageId: 7 });
  const recordings = { id: 0, time: 0, stalled: false };
  const invokeNative = vi.mocked(invoke);
  invokeNative.mockImplementation(async (name, args) => {
    switch (name) {
      case "begin_conversation":
        return 5;
      case "start_recording":
        recordings.id++;
        recordings.time = 0;
        return "fixture";
      case "meter": {
        const live = args && "confirmed" in args;
        if (live && !recordings.stalled) recordings.time += 20;
        return {
          recordingId: recordings.id,
          analyzedMs: recordings.time,
          ...(live && { live: { audio: recordings.stalled ? "" : pcm(20) } }),
        };
      }
      case "stop_live_input":
        return { audio: pcm(5, 2) };
      case "cancel_recording":
      case "end_conversation":
        return;
      default:
        throw new Error(name);
    }
  });
  const events = {
    caption: vi.fn(),
    chunk: vi.fn<(chunk: LiveChunk) => void>(),
    level: vi.fn(),
    paused: vi.fn(),
    video: vi.fn(),
    error: vi.fn(),
    gap: vi.fn(),
  };
  const session = new LiveSession(
    setupFor({ provider: "openai", openai: "gpt-live-1.2" }, "en", 1),
    { listener: "Friend", situation: "Share news." },
    events,
  );
  channel.send.mockImplementation((data) => {
    if (JSON.parse(data).type === "session.close") emit("session.closed");
  });
  return { session, events, emit, channel, close, recordings, invokeNative };
}

test("one continuous input accepts caller deltas across interruptions and through session.closed", async () => {
  const { session, events, channel, emit, close, invokeNative } = call();
  await session.start(null);
  emit("session.usage.updated", { usage: { seconds: 12 } });
  expect(session.usageId).toBe(7);
  expect(channel.send).not.toHaveBeenCalled();
  expect(events.caption).not.toHaveBeenCalled();
  emit("session.delegation.created", { delegation: { target: "client", id: "sample" } });
  const background = JSON.parse(channel.send.mock.calls[0]?.[0] ?? "{}");
  expect(background.type).toBe("session.thinking.append");
  expect(background.delegation_id).toBe("sample");
  const input = (event_id: string, delta: string, start_ms: number) =>
    emit("session.input_transcript.delta", { event_id, delta, start_ms, end_ms: start_ms + 30 });
  const output = (delta: string, start_ms: number) =>
    emit("session.output_transcript.delta", { delta, start_ms, end_ms: start_ms + 30 });
  input("a", "I I", 0);
  input("a", "I I", 0);
  output("Mm.", 5);
  await vi.advanceTimersByTimeAsync(1300);
  input("c", " mean", 31);
  expect(events.level.mock.calls.length).toBeGreaterThan(60);
  expect(invokeNative.mock.calls.filter(([cmd]) => cmd === "start_recording")).toHaveLength(1);
  output("queued but never played", 1450);
  channel.send.mockImplementation((data) => {
    if (JSON.parse(data).type !== "session.close") throw "Unexpected request";
    input("d", " الخميس.", 1300);
    output("Thursday?", 1200);
    output("not heard", 1300);
    emit("session.closed", { usage: { seconds: 15 } });
    input("e", "too late", 111);
  });
  const stopped = session.close();
  expect(session.close()).toBe(stopped);
  await stopped;
  expect(events.caption.mock.calls.map(([part]) => [part.speaker, part.text])).toEqual([
    ["you", "I I"],
    ["partner", "Mm."],
    ["you", " mean"],
    ["you", " الخميس."],
    ["partner", "Thursday?"],
  ]);
  expect(close).toHaveBeenCalledOnce();
  const tail = events.chunk.mock.calls.at(-1)?.[0];
  expect(tail).toMatchObject({ track: "you", durationMs: 5, data: pcm(5, 2) });
  expect(invokeNative).toHaveBeenLastCalledWith("end_conversation", {
    id: 5,
    usage: {
      elapsedMs: 1300,
      snapshot: { voiceMs: 15000, standbyMs: 0, videoMs: 0, reported: true },
    },
    recordedMs: 1325,
    videoMs: 0,
  });
});

test("muting drains once, switching while muted keeps the gap and starts only on unmute", async () => {
  const { session, events, invokeNative } = call();
  await session.start(null);
  await session.mute(true);
  await session.switchMic("usb");
  await vi.advanceTimersByTimeAsync(500);
  expect(events.level).toHaveBeenCalledOnce();
  await session.mute(false);
  expect(invokeNative).toHaveBeenCalledWith("start_recording", { deviceId: "usb", liveId: 5 });
  expect(events.chunk.mock.calls.map(([part]) => part.atMs)).toEqual([0, 20, 500]);
  await session.close();
  expect(events.chunk.mock.calls.map(([part]) => part.atMs)).toEqual([0, 20, 500, 520]);
});

test("a stalled microphone pauses once while partner captions remain available", async () => {
  const { session, events, recordings, emit } = call();
  await session.start(null);
  recordings.stalled = true;
  await vi.advanceTimersByTimeAsync(500);
  expect(events.paused).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(100);
  expect(events.paused).toHaveBeenCalledOnce();
  emit("session.output_transcript.delta", { delta: "oui", start_ms: 550, end_ms: 600 });
  expect(events.caption).toHaveBeenCalledWith(
    expect.objectContaining({ speaker: "partner", text: "oui" }),
  );
  await session.close();
});

test("an unexpected session configuration never opens the microphone", async () => {
  const { session, recordings, close } = call("high");
  await expect(session.start(null)).rejects.toBe("error.noReply");
  expect(recordings.id).toBe(0);
  expect(close).toHaveBeenCalledOnce();
});

test.each(["timeout", "disconnect"])(
  "a %s while draining still retains late text and marks the call incomplete",
  async (fault) => {
    const { session, events, emit, channel, close, invokeNative } = call();
    await session.start(null);
    await vi.advanceTimersByTimeAsync(100);
    channel.send.mockImplementation(() => {});
    const closing = expect(session.close()).rejects.toBe("error.callEnded");
    await vi.advanceTimersByTimeAsync(1800);
    emit("session.input_transcript.delta", { delta: " later", start_ms: 0, end_ms: 100 });
    if (fault === "disconnect") channel.onclose();
    else await vi.advanceTimersByTimeAsync(1200);
    await closing;
    expect(events.caption).toHaveBeenCalledWith(
      expect.objectContaining({ speaker: "you", text: " later" }),
    );
    expect(events.gap).toHaveBeenCalledWith({
      track: "partner",
      startMs: 99,
      endMs: 100,
      reason: "disconnect",
    });
    expect(close).toHaveBeenCalledOnce();
    expect(invokeNative).toHaveBeenLastCalledWith("end_conversation", expect.anything());
  },
);

test("an acknowledged connection loss during hangup still interrupts the review", async () => {
  const { session, emit, channel, close } = call();
  await session.start(null);
  channel.send.mockImplementation(() => emit("session.closed", { reason: "connection_lost" }));
  await expect(session.close()).rejects.toBe("error.callEnded");
  expect(close).toHaveBeenCalledOnce();
});

test("a cancelled permission request does not keep hangup waiting", async () => {
  const { session, invokeNative } = call();
  const finish = deferred<string>();
  invokeNative.mockResolvedValueOnce(5).mockImplementationOnce(() => finish.promise);
  const opening = session.start(null);
  await vi.advanceTimersByTimeAsync(10);
  await session.close();
  expect(invokeNative).toHaveBeenCalledWith("cancel_recording");
  finish.resolve("late");
  await expect(opening).rejects.toBe("error.callEnded");
  expect(invokeNative.mock.calls.some(([cmd]) => cmd === "meter")).toBe(false);
});
