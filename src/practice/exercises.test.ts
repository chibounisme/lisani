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
  expect(questionFor(call, "Friday afternoon works for me.").evidence).toBe("Friday afternoon");
  expect(questionFor(call, "Friday afternoon would be perfect.").evidence).toBe("Friday afternoon");
  expect(questionFor(call, "Friday afternoon would work.").evidence).toBe("Friday afternoon");
  expect(questionFor(call, "Would Friday afternoon work for you?").evidence).toBe(
    "Friday afternoon",
  );
  for (const text of [
    "I cannot do Monday. I can do Friday.",
    "I’m busy on Tuesday, but Friday works.",
    "Tuesday, sorry, Friday.",
    "Can we try Friday instead of Monday?",
    "Can I move the appointment to Friday?",
    "I'm available on Friday.",
    "Friday is good for me.",
  ])
    expect(questionFor(call, text).evidence).toBe("Friday");
  for (const text of [
    "Tuesday does not work.",
    "I can’t do Monday.",
    "Next Monday is impossible.",
    "I am unavailable on Friday.",
    "Not Friday or Monday.",
    "Monday or Friday?",
    "Friday afternoon doesn’t work.",
    "I have to work Friday afternoon.",
    "I work on Friday afternoon.",
    "My shift at work is Friday afternoon.",
    "I have a work meeting on Friday afternoon.",
    "I work on Friday afternoon and I'm free later.",
    "I'm only available after Friday afternoon.",
    "I have a good reason to work on Friday afternoon.",
    "Friday afternoon works badly for me.",
    "Friday afternoon or Saturday morning.",
    "Friday afternoon would conflict with another appointment.",
    "Friday afternoon would be the worst time for me.",
    "I wish I could do Friday afternoon.",
    "I can’t do Friday afternoon but I could do Monday if we move the team meeting.",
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

it("picks a detail from the speaker in each situation", () => {
  const answers = [
    ["release", "Customers cannot pay.", "pay"],
    ["tool", "I’d miss my notebook.", "notebook"],
    ["turn", "My train was delayed.", "delayed"],
    ["describe", "Look for a white cable.", "cable"],
    ["review", "I’d read the logs.", "logs"],
    ["outage", "We rolled back the change.", "rolled back"],
    ["call", "I’m free on Friday.", "Friday"],
    ["plans", "How about tomorrow?", "tomorrow"],
    ["train", "Meet me at the station.", "station"],
    ["quote", "Please send the revised quote.", "revised"],
    ["directions", "Turn left at the library.", "left"],
    ["deadline", "The draft is due at four.", "four"],
  ] as const;
  expect(answers.map(([id]) => id).sort()).toEqual(exercises.map((e) => e.id).sort());
  for (const [id, text, detail] of answers) {
    const exercise = exercises.find((e) => e.id === id);
    if (!exercise) throw new Error(id);
    const questions = [false, true].flatMap((challenge) =>
      [false, true].map((friendly) => questionFor(exercise, text, { challenge, friendly })),
    );
    expect(
      questions.map((q) => q.evidence),
      id,
    ).toEqual(Array(4).fill(detail));
    expect(new Set(questions.map((q) => q.text)).size, id).toBe(4);
  }
});

it("does not recommend an option that has been ruled out", () => {
  const review = exercises.find((e) => e.id === "review");
  if (!review) throw new Error("Missing code review exercise");
  for (const text of [
    "We can’t roll back.",
    "We ruled out a rollback.",
    "I would never revert this.",
    "I wouldn’t run the tests.",
    "The test isn’t useful.",
    "We are not going to test this.",
    "I can check with the manager.",
  ]) {
    for (const exercise of [daily, review]) {
      for (const friendly of [false, true]) {
        const reply = questionFor(exercise, text, { friendly });
        expect(reply.text, text).not.toMatch(/roll|test/i);
      }
    }
  }
});
