import { invoke } from "@tauri-apps/api/core";
import { beforeEach, expect, test, vi } from "vitest";
import { coachingEstimate, enterKey, failure, matches } from "./client";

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

test("a credential-shaped error is never displayed", () => {
  expect(failure("Bearer fictional")).not.toContain("fictional");
  expect(failure("Error with sk-fictional")).not.toContain("fictional");
  expect(failure("Check billing.")).toBe("Check billing.");
});

const explanation = {
  insight: "The listener needs a reason to act.",
  retry: "Name the decision before the background.",
  moment: null,
};
test("a correction invalidates the old quote, including a change in case", () => {
  const suggestion = { ...explanation, quote: "Call on Friday", focus: "nextStep" } as const;
  expect(matches("Call on Friday.", suggestion)).toBe(true);
  expect(matches("call on Friday.", suggestion)).toBe(false);
  expect(matches("Call on Tuesday.", suggestion)).toBe(false);
  expect(matches("Call on Friday.", { ...suggestion, quote: " " })).toBe(false);
  expect(matches("☕".repeat(121), { ...suggestion, quote: "☕".repeat(121) })).toBe(false);
});

test("a proposed opening must keep a later statement intact after a correction", () => {
  const opening = (text: string, quote: string) =>
    matches(text, { ...explanation, focus: "opening", quote });
  for (const text of ["I can’t publish", "I can't publish", "I can not publish"]) {
    for (const quote of ["I can", "publish"]) {
      expect(opening(text, quote)).toBe(false);
      expect(opening(`Here is why. ${text}`, quote)).toBe(false);
      expect(matches(text, { ...explanation, focus: "detail", quote })).toBe(false);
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
    { ...explanation, focus: ["reference"], quote: text },
    { ...explanation, focus: "split", quote: text, claim: "rushed" },
    { ...explanation, focus: "constructor", quote: text },
  ]) {
    expect(matches(text, data)).toBe(false);
  }
});

test("advice needs task-specific evidence and the requested focus", () => {
  const text = "We should send the order.";
  const advice = { ...explanation, focus: "grammar", quote: text };
  expect(matches(text, advice, "wording")).toBe(true);
  expect(matches(text, advice, "clarity")).toBe(false);
  for (const insight of [
    "Slow down.",
    "You sound really nervous.",
    "Your speed is fine.",
    "Add 12 decibels.",
    "Visit example.com today.",
    "Listen to your voice.",
    explanation.retry,
    "a".repeat(221),
  ]) {
    expect(matches(text, { ...advice, insight }), insight).toBe(false);
  }
  expect(matches(text, { quote: text, focus: "detail" })).toBe(false);
  expect(matches(text, { ...advice, moment: "gap" })).toBe(false);
});

test("an exact quotation cannot license unsupported sound or a reversed decision", () => {
  const quote = "I can’t publish.";
  const advice = { ...explanation, quote, focus: "reference" };
  expect(matches(quote, advice)).toBe(true);
  for (const line of [
    "You spoke too quickly.",
    "Your delivery was monotone.",
    "You were talking slowly.",
    "Say that you can publish.",
    "Try the example I can publish.",
    "word ".repeat(31).trimEnd(),
  ]) {
    expect(matches(quote, { ...advice, retry: line }), line).toBe(false);
    expect(matches(quote, { ...advice, insight: line }), line).toBe(false);
  }
  const inherited = Object.assign(Object.create({ quote }), explanation, {
    focus: "reference",
    extra: 1,
  });
  expect(matches(quote, inherited)).toBe(false);
});

test("a pacing reply can only reference the authorized gap", () => {
  const text = "Check the train.";
  const reply = {
    ...explanation,
    focus: "pacing",
    quote: text,
    moment: "gap",
    retry: "Try a pause after the request.",
  };
  expect(matches(text, reply, "pacing")).toBe(false);
  expect(matches(text, reply, "auto", true)).toBe(true);
  expect(matches(text, reply, "clarity", true)).toBe(false);
  expect(matches(text, { ...reply, moment: null }, "pacing", true)).toBe(false);
});

test("preview cost includes a fixed prompt allowance and a full output allowance", () => {
  const short = coachingEstimate("See you soon.", "Say goodbye.");
  expect(short).toBeGreaterThan((800 * 0.1 + 448 * 0.5) / 1_000_000);
  expect(coachingEstimate("See you soon.".repeat(5), "Say goodbye.")).toBeGreaterThan(short);
});
