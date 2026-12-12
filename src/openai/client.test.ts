import { invoke } from "@tauri-apps/api/core";
import { beforeEach, expect, test, vi } from "vitest";
import { coachingEstimate, enterKey, failure, matches, switchAccess } from "./client";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));
beforeEach(() => vi.clearAllMocks());

test("native key entry never includes a webview secret or a model lookup", async () => {
  await enterKey(false);
  await enterKey(true);
  expect(vi.mocked(invoke).mock.calls).toEqual([
    ["set_openai_key", { source: "session" }],
    ["set_openai_key", { source: "save" }],
  ]);
});

test("failed key removal keeps the switch enabled until the retry succeeds", async () => {
  const change = vi.fn();
  vi.mocked(invoke).mockRejectedValueOnce(new Error("declined"));
  await expect(switchAccess(false, change)).rejects.toThrow("declined");
  expect(change).not.toHaveBeenCalled();
  await switchAccess(false, change);
  expect(change).toHaveBeenCalledExactlyOnceWith(false);
  expect(invoke).toHaveBeenCalledTimes(2);
  expect(invoke).toHaveBeenCalledWith("forget_openai_key", { saved: false });
});

test("a credential-shaped error is never displayed", () => {
  expect(failure("Bearer fictional")).not.toContain("fictional");
  expect(failure("Error with sk-fictional")).not.toContain("fictional");
  expect(failure("Check billing.")).toBe("Check billing.");
});

test("a correction invalidates the old quote, including a change in case", () => {
  const suggestion = { quote: "Call on Friday", focus: "nextStep" } as const;
  expect(matches("Call on Friday.", suggestion)).toBe(true);
  expect(matches("call on Friday.", suggestion)).toBe(false);
  expect(matches("Call on Tuesday.", suggestion)).toBe(false);
  expect(matches("Call on Friday.", { ...suggestion, quote: " " })).toBe(false);
  expect(matches("☕".repeat(121), { ...suggestion, quote: "☕".repeat(121) })).toBe(false);
});

test("a proposed opening must keep a later statement intact after a correction", () => {
  const opening = (text: string, quote: string) => matches(text, { focus: "opening", quote });
  for (const text of ["I can’t publish", "I can't publish", "I can not publish"]) {
    for (const quote of ["I can", "publish"]) {
      expect(opening(text, quote)).toBe(false);
      expect(opening(`Here is why. ${text}`, quote)).toBe(false);
      expect(matches(text, { focus: "detail", quote })).toBe(false);
    }
  }
  for (const [text, quote] of [
    ["We have a problem. I can publish it. No, I can’t publish it.", "I can publish it."],
    ["We have a problem. I can publish it. I cannot publish it.", "I can publish it."],
    ["I can’t publish it. I can publish it.", "I can publish it."],
    ["We agreed. We will deliver. We won't deliver.", "We will deliver."],
    ["One last thing. Tuesday afternoon works. No, Friday afternoon.", "Tuesday afternoon works."],
  ] as const)
    expect(opening(text, quote)).toBe(false);
  expect(opening("I can’t publish it. I can send a draft.", "I can send a draft.")).toBe(true);
  expect(opening("Tuesday, sorry, Thursday", "Tuesday")).toBe(false);
  expect(opening("Tuesday, sorry, Thursday", "Thursday")).toBe(false);
  expect(
    opening("Wait. I recommend Tuesday. Sorry, I recommend Thursday.", "I recommend Tuesday"),
  ).toBe(false);
  expect(opening("I recommend we wait. Both payments failed.", "I recommend we wait")).toBe(false);
  expect(opening("I recommend we wait. Both payments failed.", "Both payments failed.")).toBe(
    false,
  );
  expect(opening("Both payments failed. I recommend we wait.", "I recommend we wait")).toBe(true);
  expect(
    opening("No, actually, both payments failed. I recommend we wait.", "I recommend we wait."),
  ).toBe(true);
  expect(
    opening("Both payments failed. I recommend we wait until Friday.", "I recommend we wait"),
  ).toBe(false);
  expect(opening("Both payments failed. I can’t publish.", "I can’t publish.")).toBe(true);
});

test("untrusted output cannot add a claim or coerce a focus into an allowed key", () => {
  const text = "Call the customer.";
  for (const data of [
    null,
    [],
    { focus: ["reference"], quote: text },
    { focus: "split", quote: text, claim: "rushed" },
    { focus: "constructor", quote: text },
  ]) {
    expect(matches(text, data)).toBe(false);
  }
});

test("preview cost includes a fixed prompt allowance and a full output allowance", () => {
  const short = coachingEstimate("See you soon.", "Say goodbye.");
  expect(short).toBeGreaterThan((400 * 0.1 + 256 * 0.5) / 1_000_000);
  expect(coachingEstimate("See you soon.".repeat(5), "Say goodbye.")).toBeGreaterThan(short);
});
