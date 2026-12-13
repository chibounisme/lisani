import { expect, test } from "vitest";
import { appointment, deadline, matchingChoice } from "./calls";
import { drillTitle, spokenPrompt, type Turn } from "./modes";
import { firstTurn, turnsNeeded } from "./plans";

function respond(turn: Turn, label: string) {
  const choice = turn.choices?.find((item) => item.label === label);
  if (!choice || !("next" in choice)) throw new Error(`Missing turn after ${label}`);
  return choice.next;
}

test("the desk offers choices, waits for a readback and leaves a refused slot open", () => {
  const offers = respond(appointment(0), "Hear available times");
  const choices = offers.choices ?? [];
  for (const words of ["3 pm", "Thursday at three, please.", "Three works for me."]) {
    expect(matchingChoice(choices, words)?.label).toBe("I chose 3 pm");
  }
  for (const words of [
    "I can’t do Thursday at three.",
    "Ten or three?",
    "Three, sorry, ten.",
    "Thursday",
    "Three am",
    "Tuesday at three",
    "3?",
    "",
  ]) {
    expect(matchingChoice(choices, words)).toBeUndefined();
  }
  const readback = respond(offers, "I chose 3 pm");
  expect(readback.partner?.words).toContain("Tuesday at 3 pm");
  expect(readback.choices).toContainEqual(
    expect.objectContaining({
      label: "I left it open",
      reply: "I’ll keep your original appointment for now.",
    }),
  );
  expect(readback.choices).toContainEqual(
    expect.objectContaining({
      label: "I specified Thursday at 3 pm",
      reply: "You’re booked for Thursday at 3 pm.",
    }),
  );
  const later = respond(offers, "I asked for another time");
  expect(respond(later, "I chose 4 pm").partner?.words).toContain("Thursday at 4 pm");
});

test("the client supplies a missing requirement without treating a preview as approval", () => {
  const call = deadline(0);
  expect(call.partner?.words).not.toContain("approved");
  expect(respond(call, "I asked for details").partner?.words).toContain(
    "approved release before our noon demo",
  );
  expect(respond(call, "I offered a preview").partner?.words).toContain("preview alone won’t work");
  expect(deadline(1).partner?.words).toContain("approved release before our 10 am demo");
});

test("the spoken prompt includes the facts for both audiences and only the caller’s lines on a call", () => {
  const brief = firstTurn("audience", 0, false, "");
  const customer = respond(brief, "Switch to the customer");
  for (const turn of [brief, customer]) {
    expect(spokenPrompt(turn)).toContain(turn.prompt);
    expect(spokenPrompt(turn)).toContain("20 minutes");
  }
  const visit = appointment(0);
  expect(spokenPrompt(visit)).toBe(visit.partner?.words);
});

test("new briefs keep role and number of questions while changing the answer", () => {
  const talk = firstTurn("presentation", 0, false, "");
  expect(respond(talk, "Take questions").shortfall).toBe(14);
  for (const n of [1, 2, 3] as const) {
    const fresh = firstTurn("presentation", n, false, "");
    expect(turnsNeeded(talk) + turnsNeeded(fresh)).toBe(6);
    expect(respond(fresh, "Take questions").shortfall).not.toBe(14);
    expect(turnsNeeded(appointment(n))).toBe(3);
    const text = firstTurn("verse", n, false, "My own passage");
    expect(text.line).toBeUndefined();
    expect(text.prompt).not.toContain("My own passage");
  }
});

test("the history title keeps test outcomes separate from practice", () => {
  expect(drillTitle("test-call")).toBe("Practice call · Test");
  expect(drillTitle("incomplete-call")).toBe("Practice call · Test incomplete");
  expect(drillTitle("drill-pacing")).toBe("Pace a sentence");
  expect(drillTitle("personal")).toBeUndefined();
});
