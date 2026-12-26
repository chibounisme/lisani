import { invoke } from "@tauri-apps/api/core";
import { afterEach, expect, it, vi } from "vitest";
import { cached, remember, remove } from "../../records/archive";
import { blankCall } from "../../records/call";
import { LocalTake } from "./record";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));
vi.mock("../../records/unsaved", () => ({ protectChanges: vi.fn() }));

const bridge = vi.mocked(invoke);
const line = { startMs: 650, endMs: 2800 };

afterEach(async () => {
  bridge.mockReset().mockResolvedValue(undefined);
  await remove();
  bridge.mockReset();
});

async function record(durationMs: number, data = "audio", interrupted = false) {
  const call = blankCall({ title: "", scene: { situation: "Set a date", listener: "Manager" } });
  remember({ ...call, durationMs: 3000, status: "complete" });
  bridge.mockImplementation(async (command) => {
    if (command === "start_take") return 7;
    if (command === "meter") return { recordingId: 7, interrupted, analyzedMs: 500 };
    if (command === "finish_take") return { durationMs, data };
  });
  const closed = vi.fn();
  const take = new LocalTake(call.id, line, closed);
  await take.start(null, vi.fn());
  await take.stop(true);
  expect(closed).toHaveBeenCalledOnce();
  expect(bridge).toHaveBeenLastCalledWith("clear_session", { quit: false });
  return { id: call.id, takes: cached(call.id)?.takes, error: closed.mock.calls[0]?.[0] };
}

it("links a full two-minute take to its original line and saves the audio separately", async () => {
  const { id, takes, error } = await record(120_000);
  expect(error).toBeUndefined();
  expect(takes).toEqual([
    expect.objectContaining({
      ...line,
      durationMs: 120_000,
      track: expect.stringMatching(/^retry-/),
    }),
  ]);
  expect(bridge).toHaveBeenCalledWith("archive_append", {
    id,
    chunks: [{ track: takes?.[0]?.track, atMs: 0, durationMs: 120_000, data: "audio" }],
  });
});

it.each([0, -1, 1.5, Number.NaN, 120_001])(
  "rejects a duration of %d ms before saving",
  async (duration) => {
    const { takes, error } = await record(duration);
    expect(error).toBeInstanceOf(Error);
    expect(takes).toEqual([]);
    expect(bridge.mock.calls.map(([name]) => name)).not.toContain("archive_append");
  },
);

it("does not add a take without audio", async () => {
  const { takes, error } = await record(500, "");
  expect(error).toBeInstanceOf(Error);
  expect(takes).toEqual([]);
});

it("cancels a microphone interruption before finishing the take", async () => {
  const { takes, error } = await record(500, "audio", true);
  expect(error).toBeInstanceOf(Error);
  expect(takes).toEqual([]);
  expect(bridge).toHaveBeenCalledWith("cancel_recording");
  expect(bridge.mock.calls.map(([name]) => name)).not.toContain("finish_take");
});
