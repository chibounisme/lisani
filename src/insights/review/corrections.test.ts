import { invoke } from "@tauri-apps/api/core";
import { expect, it, vi } from "vitest";
import { conversation } from "../../../tests/fixtures/conversation";
import { cached, remember } from "../../records/archive";
import { correct, corrected, validText } from "./corrections";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn(async () => undefined) }));

it("invalidates affected claims with no new paid request while keeping the original", async () => {
  const call = conversation();
  const t = call.turns[3];
  if (!t) throw new Error("Missing answer");
  remember(call);
  await correct(call.id, t, "No, not Friday.");
  expect(cached(call.id)?.review).toMatchObject({ state: "stale", findings: [{ kind: "repeat" }] });
  expect(cached(call.id)?.review?.goal).toBeUndefined();
  expect(cached(call.id)?.turns[3]).toMatchObject({ text: "No, not Friday.", original: t.text });
  expect(cached(call.id)?.ranges).toEqual(call.ranges);
  expect(() => correct(call.id, t, "Wait.")).toThrow();
  expect(vi.mocked(invoke).mock.calls.map(([n]) => n)).toEqual(["archive_update"]);
});

it("a correction on the partner side removes any inference that depended on the reply", () => {
  const call = conversation();
  const t = call.turns[4];
  if (!t) throw new Error("Missing reply");
  const amended = corrected(call, t, "Did you say Saturday?");
  expect(amended.review?.findings.map((f) => f.kind)).toEqual(["repeat"]);
  expect(amended.language).toBe("Unknown");
  expect(amended.reflection).toBe(call.reflection);
});

it("keeps mixed input, rejects credentials and catches control characters", () => {
  expect(validText("غدوة matin, quand tu veux.")).toBe(true);
  expect(validText("   ")).toBe(false);
  expect(validText("Copied sk-not-a-real-key")).toBe(false);
  expect(validText("Bad\x00data")).toBe(false);
});
