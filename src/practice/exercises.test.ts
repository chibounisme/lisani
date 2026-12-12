import { describe, expect, it } from "vitest";
import { daily, exercises, topics } from "./exercises";
import { questionFor } from "./feedback";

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
    expect(questionFor(daily, "…", false)).toEqual({ text: daily.followUp });
    expect(questionFor(daily, "", true)).toEqual({ text: daily.challenge });
  });
  it("responds to checkout trouble and uses the speaker’s corrected intent", () => {
    const reply = questionFor(
      daily,
      "I’d wait until Tuesday … sorry, Thursday. Two customers still can’t check out.",
      false,
    );
    expect(reply.text).toMatch(/checkout/);
    const revision = questionFor(
      daily,
      "We could ship Friday. Actually, no. I wouldn’t release until the tests pass.",
      false,
    );
    expect(revision.text).toMatch(/test/i);
    expect(revision.text).not.toMatch(/friday/i);
  });
});
