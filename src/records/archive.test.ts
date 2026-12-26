import { invoke } from "@tauri-apps/api/core";
import { afterEach, expect, it, vi } from "vitest";
import { deferred } from "../../tests/support/deferred";
import {
  cached,
  drainWrites,
  listCalls,
  openCall,
  persist,
  readMedia,
  remember,
  remove,
  saved,
  trim,
  update,
} from "./archive";
import { blankCall, type Call } from "./call";
import { outline } from "./summary";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));
vi.mock("./unsaved", () => ({ protectChanges: vi.fn() }));

import { protectChanges } from "./unsaved";

const bridge = vi.mocked(invoke);
function recording(id: string, parentId?: string): Call {
  return {
    ...blankCall({
      title: "",
      scene: { situation: "Order coffee", listener: "Barista" },
      parentId,
    }),
    id,
    status: "complete",
    durationMs: 1000,
    ranges: { you: [[0, 1000]], partner: [], camera: [] },
    turns: [{ id: "t1", speaker: "you", startMs: 100, endMs: 800, text: "قهوة" }],
  };
}
afterEach(async () => {
  bridge.mockReset().mockResolvedValue(undefined);
  await remove();
  bridge.mockReset();
});

it("evicts the complete family reported by the store even when a middle retry was never opened", async () => {
  const root = recording("root");
  const other = recording("other");
  remember(root);
  remember(other);
  remember(recording("retry2", "retry1"));
  bridge.mockResolvedValueOnce(["root", "retry1", "retry2"]);
  await remove("root");
  expect(cached("root")).toBeUndefined();
  expect(cached("retry2")).toBeUndefined();
  expect(cached("other")).toBe(other);
});

it("does not reintroduce a deleted recording from a delayed open or list", async () => {
  const item = recording("a");
  const open = deferred<Call>();
  const list = deferred<unknown>();
  bridge
    .mockReturnValueOnce(open.promise)
    .mockReturnValueOnce(list.promise)
    .mockResolvedValueOnce(["a"])
    .mockRejectedValueOnce("Deleted")
    .mockResolvedValueOnce([]);
  const opening = openCall("a");
  const listing = listCalls();
  await remove("a");
  open.resolve(item);
  list.resolve([outline(item)]);
  await expect(opening).rejects.toBe("Deleted");
  expect(await listing).toEqual([]);
  expect(cached("a")).toBeUndefined();
});

it("keeps a failed deletion visible and retries a failed save in order before quitting", async () => {
  remember(recording("a"));
  bridge.mockRejectedValueOnce("Storage");
  await expect(remove("a")).rejects.toBe("Storage");
  expect(cached("a")).toBeDefined();
  bridge.mockRejectedValueOnce("Full");
  await expect(update("a", { reflection: "أولًا" })).rejects.toBe("Full");
  await expect(saved("a")).rejects.toThrow();
  await expect(drainWrites()).rejects.toThrow();
  expect(protectChanges).toHaveBeenLastCalledWith(true);
  const first = deferred<void>();
  const last = deferred<void>();
  bridge.mockReturnValueOnce(first.promise).mockReturnValueOnce(last.promise);
  const saving = update("a", { reflection: "second" });
  const drained = vi.fn();
  const waiting = drainWrites().then(drained);
  const later = update("a", { reflection: "last" });
  first.resolve();
  await saving;
  expect(drained).not.toHaveBeenCalled();
  last.resolve();
  await Promise.all([waiting, later]);
  expect(drained).toHaveBeenCalledTimes(1);
  expect(protectChanges).toHaveBeenLastCalledWith(false);
  expect(cached("a")?.reflection).toBe("last");
});

it("a failed first save cannot trap the user in the app when no call was created", async () => {
  bridge.mockRejectedValueOnce("Storage");
  await expect(persist(recording("a"), true)).rejects.toBe("Storage");
  await expect(drainWrites()).resolves.toBeUndefined();
});

it("a queued patch must not restore a deleted camera or retry", async () => {
  const call = recording("a");
  call.video = true;
  call.reviewVideo = true;
  call.ranges.camera = [[0, 801]];
  call.takes = [{ track: "retry-one", durationMs: 800, startMs: 100, endMs: 850, createdMs: 1 }];
  remember(call);
  await trim("a", "camera");
  await trim("a", "retry-one");
  await update("a", {
    video: true,
    reviewVideo: true,
    takes: call.takes,
    ranges: call.ranges,
    reflection: "Keep this",
  });
  expect(cached("a")).toMatchObject({
    video: false,
    reviewVideo: false,
    ranges: { camera: [] },
    takes: [],
    reflection: "Keep this",
  });
});

it("a damaged summary becomes a removable row, without leaking private metadata into History", async () => {
  const call = recording("a");
  const bad = {
    ...outline(call),
    id: "other",
    scene: null,
    firstLine: {},
    reflection: "Private",
    turns: call.turns,
  };
  bridge.mockResolvedValueOnce([bad, outline(call)]);
  const rows = await listCalls();
  expect(rows).toHaveLength(2);
  expect(rows.find((c) => c.id === "other")).toMatchObject({
    status: "partial",
    scene: { situation: "", listener: "" },
  });
  expect(JSON.stringify(rows)).not.toContain("Private");
});

it("preserves surviving captions and local media without rewriting a damaged review", async () => {
  const item = recording("a");
  bridge.mockResolvedValueOnce({
    ...item,
    turns: [null, ...item.turns],
    review: { findings: [null] },
    measured: [null],
    recoveredRanges: { you: [[0, 1000]] },
    recoveredCameraMs: [170, 260, 340],
    trimmedTracks: [],
  });
  const call = await openCall("a");
  expect(call).toMatchObject({
    status: "partial",
    turns: item.turns,
    video: true,
    ranges: { you: [[0, 1000]], camera: [[170, 341]] },
  });
  expect(call.review).toBeUndefined();
  await drainWrites();
  expect(bridge).toHaveBeenCalledTimes(1);
});

it("never opens one call under another id or overwrites data from a newer version", async () => {
  bridge
    .mockResolvedValueOnce(recording("wrong"))
    .mockResolvedValueOnce({ ...recording("a"), version: 2 });
  await expect(openCall("a")).rejects.toThrow();
  await expect(openCall("a")).rejects.toThrow();
  expect(cached("a")).toBeUndefined();
  expect(cached("wrong")).toBeUndefined();
  expect(bridge).toHaveBeenCalledTimes(2);
});

it("media remains accessible when no metadata survived", async () => {
  bridge.mockResolvedValueOnce({
    id: "a",
    createdMs: 1,
    metadataUnavailable: true,
    recoveredDurationMs: 1550,
    recoveredRanges: { you: [[20, 1550]], partner: [[50, 175]] },
    recoveredCameraMs: [130, 206],
  });
  const call = await openCall("a");
  expect(call).toMatchObject({
    id: "a",
    status: "partial",
    durationMs: 1550,
    ranges: { you: [[20, 1550]], partner: [[50, 175]], camera: [[130, 207]] },
  });
  expect(bridge).toHaveBeenCalledTimes(1);
});

it("a delayed camera read cannot return data after successful deletion", async () => {
  const read = deferred<unknown>();
  bridge
    .mockReturnValueOnce(read.promise)
    .mockResolvedValueOnce(undefined)
    .mockResolvedValueOnce([]);
  const pending = readMedia("a", 10, 100, "camera");
  await trim("a", "camera");
  read.resolve([{ track: "camera", atMs: 25, durationMs: 0, data: "removed" }]);
  expect(await pending).toEqual([]);
});

it("only requests a playback copy when the caller asks for echo reduction", async () => {
  bridge.mockResolvedValue([]);
  const args = { id: "a", startMs: 10, endMs: 100, track: "you" };
  await readMedia("a", 10, 100, "you");
  expect(bridge).toHaveBeenLastCalledWith("archive_media", { ...args, reduceEcho: false });
  await readMedia("a", 10, 100, "you", true);
  expect(bridge).toHaveBeenLastCalledWith("archive_media", { ...args, reduceEcho: true });
});

it("only the last queued metadata write releases the quit guard", async () => {
  const first = deferred<void>();
  const last = deferred<void>();
  remember(recording("a"));
  bridge.mockReturnValueOnce(first.promise).mockReturnValueOnce(last.promise);
  const initial = update("a", { reflection: "First" });
  const savedLast = saved("a");
  const latest = update("a", { reflection: "Last" });
  expect(protectChanges).toHaveBeenLastCalledWith(true);
  first.resolve();
  await initial;
  expect(protectChanges).toHaveBeenLastCalledWith(true);
  last.resolve();
  await Promise.all([latest, savedLast]);
  expect(protectChanges).toHaveBeenLastCalledWith(false);
});
