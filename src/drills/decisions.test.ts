import { expect, test } from "vitest";
import type { Answer } from "../practice/useAnswers";
import { appointment } from "./calls";
import { reviewable, testHandoff } from "./decisions";
import type { Turn } from "./modes";
import { continuation } from "./plans";

const base: Answer = { take: null, pending: false, text: "", segments: [] };
const take = { id: 1, durationMs: 3000, interrupted: false, waveform: [] };

function next(turn: Turn, text: string) {
  const choice = testHandoff(turn, { ...base, text });
  if (typeof choice === "string" || !("next" in choice)) throw new Error("Expected a new turn");
  return choice.next;
}

test("a time in unusable audio or in a pending transcript never commits to an offer", () => {
  const offers = next(appointment(2), "Can I move my appointment?");
  const answer = { ...base, take, text: "Friday at 4 pm" };
  expect(testHandoff(offers, { ...answer, pending: true })).toBe("waiting");
  for (const signal of ["noSpeech", "quiet", "clipping", "unavailable", "interrupted"] as const) {
    expect(testHandoff(offers, { ...answer, signal })).toBe("missing");
  }
  expect(testHandoff(offers, { ...answer, signal: "usable", text: "" })).toBe("unclear");
  expect(testHandoff(offers, { ...answer, signal: "usable" })).toHaveProperty("next");
});

test("a wrong-day readback needs an explicit correction before a change is confirmed", () => {
  const offers = next(appointment(2), "Move my appointment.");
  const readback = next(offers, "Four, please.");
  expect(readback.partner?.words).toContain("Thursday at 4 pm");
  const reply = (text: string) => testHandoff(readback, { ...base, text });
  expect(reply("")).toBe("missing");
  for (const text of [
    "I can’t do Friday at 4 pm.",
    "Friday or Thursday",
    "Friday at four?",
    "Four",
    "Yes, sorry, no.",
  ]) {
    expect(reply(text)).toBe("unclear");
  }
  expect(reply("Yes")).toHaveProperty(
    "reply",
    "I’ve kept the original day. We haven’t moved the visit.",
  );
  expect(reply("No thanks.")).toHaveProperty(
    "reply",
    "I’ll keep your original appointment for now.",
  );
  expect(reply("Friday at four, please.")).toHaveProperty(
    "reply",
    "You’re booked for Friday at 4 pm.",
  );
});

test("editing a test answer can invalidate a reply, but never turns practice into a test", () => {
  const turn = next(appointment(1), "Please reschedule.");
  const answer = { ...base, text: "Two pm" };
  const selection = testHandoff(turn, answer);
  if (typeof selection === "string") throw new Error("Expected a choice");
  const items = [
    { turn, test: false },
    { turn, test: true, selection },
  ];
  expect(reviewable(items, [base, answer])).toBe(items);
  const revised = reviewable(items, [base, { ...answer, text: "Not two." }]);
  expect(revised[0]?.incomplete).toBeUndefined();
  expect(revised[1]?.incomplete).toBe(true);
});

test("an unusable last recording marks all test turns incomplete", () => {
  const turn = appointment(1);
  const items = [false, true, true].map((test) => ({ turn, test }));
  const first = { ...base, text: "Can we move my visit?" };
  for (const signal of ["noSpeech", "quiet", "unavailable", "clipping"] as const) {
    const entries = reviewable(items, [first, first, { ...base, take, signal }]);
    expect(entries.map((entry) => !!entry.incomplete)).toEqual([false, true, true]);
  }
});

test("resuming a practice turn leaves space for the rest of the call", () => {
  const turn = appointment(0);
  expect(continuation({ turn, test: false }, 3)).toHaveProperty("label", "Hear available times");
  expect(continuation({ turn, test: false }, 4)).toBeUndefined();
  expect(continuation({ turn, test: true }, 1)).toBeUndefined();
});
