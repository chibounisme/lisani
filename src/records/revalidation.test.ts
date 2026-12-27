import { invoke } from "@tauri-apps/api/core";
import { afterEach, expect, it, vi } from "vitest";
import { conversation } from "../../tests/fixtures/conversation";
import { drainWrites, listCalls, openCall, remove, update } from "./archive";
import type { Call, Outline } from "./call";
import { recover } from "./recovery";
import { outline } from "./summary";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));
vi.mock("./unsaved", () => ({ protectChanges: vi.fn() }));

const bridge = vi.mocked(invoke);
afterEach(async () => {
  bridge.mockReset().mockResolvedValue(undefined);
  await remove();
  bridge.mockReset();
});

function legacy(call: Call) {
  const data = outline(call);
  if (!data.result) throw new Error("Missing saved result");
  delete data.result.verifiedDurationMs;
  return data;
}

function lastUpdate() {
  const update = bridge.mock.calls.find(([command]) => command === "archive_update");
  if (!update) throw new Error("No metadata refresh");
  return update[1] as { meta: Call; summary: Outline };
}

it("refreshes a verified legacy summary on opening only that call, with no network or media request", async () => {
  const call = recover(conversation());
  const other = conversation();
  const data = legacy(call);
  bridge.mockResolvedValueOnce([data, legacy(other)]).mockResolvedValueOnce(call);
  const listed = await listCalls();
  expect(listed.every((c) => !c.goal)).toBe(true);
  expect(bridge).toHaveBeenCalledTimes(1);
  await openCall(call.id);
  await drainWrites();
  expect(bridge.mock.calls.map(([command]) => command)).toEqual([
    "archive_list",
    "archive_open",
    "archive_update",
  ]);
  const { meta, summary } = lastUpdate();
  expect(meta).toMatchObject({ id: call.id, reflection: call.reflection, turns: call.turns });
  expect(summary).toMatchObject({
    id: call.id,
    goal: "yes",
    result: { verifiedDurationMs: call.durationMs, state: "complete" },
  });
  expect(summary).not.toHaveProperty("reflection");
  bridge.mockResolvedValueOnce([data, legacy(other)]);
  const shown = await listCalls();
  expect(shown.find((c) => c.id === call.id)?.goal).toBe("yes");
  expect(shown.find((c) => c.id === other.id)?.goal).toBeUndefined();
});

it("updates the saved summary when only the earlier visible review lost coverage", async () => {
  const call = conversation();
  if (!call.review) throw new Error("Missing review");
  call.previousReview = { ...call.review, audioRanges: undefined };
  call.review = { ...call.review, state: "failed", issue: "auth", findings: [] };
  bridge.mockResolvedValueOnce(call);
  const reopened = await openCall(call.id);
  await drainWrites();
  const { meta, summary } = lastUpdate();
  expect(reopened.previousReview?.state).toBe("partial");
  expect(meta.previousReview?.audioMissing).toEqual([[0, call.durationMs]]);
  expect(meta.review).toMatchObject({ state: "failed", issue: "auth" });
  expect(summary.result?.state).toBe("partial");
  expect(summary.goal).toBeUndefined();
  expect(summary.clarityAt).toBeUndefined();
});

it("removes a previously counted but unsupported claim even if coverage and all findings survive", async () => {
  const call = recover(conversation());
  if (!call.review?.goal) throw new Error("Missing goal");
  call.review.goal = { ...call.review.goal, rating: "no" };
  bridge.mockResolvedValueOnce(call);
  const reopened = await openCall(call.id);
  await drainWrites();
  const { meta, summary } = lastUpdate();
  expect(reopened.review?.state).toBe("complete");
  expect(meta.review?.goal).toBeUndefined();
  expect(summary.goal).toBeUndefined();
  expect(summary.clarity).toBe("yes");
});

it("keeps a failed local refresh recoverable without replacing the user's choices on retry", async () => {
  const call = conversation();
  call.decisions = { "second-success-9000-11000": { state: "keep" } };
  call.ease = "mixed";
  bridge
    .mockResolvedValueOnce([legacy(call)])
    .mockResolvedValueOnce(call)
    .mockRejectedValueOnce(new Error("Full"));
  await listCalls();
  const reopened = await openCall(call.id);
  await expect(drainWrites()).rejects.toThrow();
  expect(reopened.decisions).toEqual(call.decisions);
  expect(outline(reopened).kept?.atMs).toBe(9000);
  await update(call.id, { reflection: "Updated after reopening" });
  await drainWrites();
  expect(bridge).toHaveBeenLastCalledWith(
    "archive_update",
    expect.objectContaining({
      meta: expect.objectContaining({
        decisions: call.decisions,
        ease: call.ease,
        reflection: "Updated after reopening",
      }),
      summary: expect.objectContaining({ ease: call.ease, goal: "yes" }),
    }),
  );
});

it("does not overwrite damaged metadata while checking a legacy summary", async () => {
  const call = conversation();
  bridge
    .mockResolvedValueOnce([legacy(call)])
    .mockResolvedValueOnce({ ...call, turns: [null, ...call.turns] });
  await listCalls();
  const reopened = await openCall(call.id);
  await drainWrites();
  expect(reopened.turns).toEqual(call.turns);
  expect(reopened.review?.goal).toBeUndefined();
  expect(bridge).toHaveBeenCalledTimes(2);
});

it.each(["decisions", "reflection", "ease"] as const)(
  "leaves unrecognized personal %s intact during automatic recovery",
  async (key) => {
    const call = conversation();
    bridge
      .mockResolvedValueOnce([legacy(call)])
      .mockResolvedValueOnce({ ...call, [key]: { choice: { state: "unknown" } } });
    await listCalls();
    const reopened = await openCall(call.id);
    await drainWrites();
    expect(reopened.turns).toEqual(call.turns);
    expect(bridge).toHaveBeenCalledTimes(2);
  },
);

it("does not rewrite previously verified evidence just to refresh local cues", async () => {
  const call = conversation();
  if (!call.review) throw new Error("Missing review");
  delete call.review.goal;
  delete call.review.clarity;
  bridge.mockResolvedValueOnce([outline(call)]).mockResolvedValueOnce(call);
  await listCalls();
  const reopened = await openCall(call.id);
  await drainWrites();
  expect(reopened.moments.length).toBeGreaterThan(0);
  expect(bridge).toHaveBeenCalledTimes(2);
});
