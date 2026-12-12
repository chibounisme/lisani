import { describe, expect, it } from "vitest";
import { daily, exercises, topics } from "./exercises";
import { questionFor } from "./followUp";

describe("individual exercises", () => {
  it("offers three different situations for each skill and a way to transfer it", () => {
    expect(new Set(exercises.map((e) => e.id)).size).toBe(12);
    for (const skill of topics) {
      const situations = exercises.filter((e) => e.skill === skill);
      expect(new Set(situations.map((e) => e.prompt)).size).toBe(3);
      for (const exercise of situations) {
        expect(exercise.realWorld.trim().length).toBeGreaterThan(0);
        expect(exercise.followUp).not.toBe(exercise.challenge);
      }
    }
  });
  it("keeps a prepared question available without usable text", () => {
    expect(questionFor(daily, "…")).toEqual({ text: daily.followUp });
    expect(questionFor(daily, "", { challenge: true })).toEqual({ text: daily.challenge });
  });
  it("responds to checkout trouble and uses the speaker’s corrected intent", () => {
    const reply = questionFor(
      daily,
      "I’d wait until Tuesday … sorry, Thursday. Two customers still can’t check out.",
    );
    expect(reply.text).toMatch(/checkout/);
    const revision = questionFor(
      daily,
      "We could ship Friday. Actually, no. I wouldn’t release until the tests pass.",
    );
    expect(revision.text).toMatch(/test/i);
    expect(revision.text).not.toMatch(/friday/i);
  });
});

it("only quotes an available time when someone reschedules", () => {
  const call = exercises.find((e) => e.id === "call");
  if (!call) throw new Error("Missing appointment exercise");
  for (const text of [
    "I cannot do Monday. I can do Friday.",
    "I’m busy on Tuesday, but Friday works.",
    "Tuesday, sorry, Friday.",
    "Can we try Friday instead of Monday?",
  ])
    expect(questionFor(call, text).evidence).toBe("Friday");
  for (const text of [
    "Tuesday does not work.",
    "I can’t do Monday.",
    "Next Monday is impossible.",
    "I am unavailable on Friday.",
    "Not Friday or Monday.",
    "Monday or Friday?",
  ])
    expect(questionFor(call, text)).toEqual({ text: call.followUp });
});

it("does not imply a test was chosen if the speaker ruled it out", () => {
  for (const text of [
    "Please skip the tests.",
    "We don’t need a test.",
    "The test is not relevant.",
  ]) {
    expect(questionFor(daily, text)).toEqual({ text: daily.followUp });
  }
});

it("changes the partner’s tone without changing the challenge or the quoted words", () => {
  for (const exercise of exercises) {
    const choices = [false, true].flatMap((hard) =>
      [false, true].map(
        (friendly) => questionFor(exercise, "", { challenge: hard, friendly }).text,
      ),
    );
    expect(new Set(choices).size).toBe(4);
  }
  const words = "The checkout still fails.";
  for (const hard of [false, true]) {
    const direct = questionFor(daily, words, { challenge: hard });
    const friendly = questionFor(daily, words, { challenge: hard, friendly: true });
    expect(friendly.text).not.toBe(direct.text);
    expect(friendly.evidence).toBe("checkout");
    expect(friendly.evidence).toBe(direct.evidence);
    expect(friendly.text.includes("deadline")).toBe(hard);
  }
});
