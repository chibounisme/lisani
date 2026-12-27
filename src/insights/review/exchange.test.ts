import { expect, it } from "vitest";
import examples from "../../../tests/fixtures/clarity.json" with { type: "json" };
import { blankCall, type Call, type Finding, luna, type Verdict } from "../../records/call";
import { supported, verdict } from "./evidence";

const confirmation = "All right, I’ve moved it to Thursday at ten. See you then.";
const line = "Thursday at ten, please.";
const objection = "The receptionist asked you to repeat the time.";

function exchange(reply: string, version = 2, text = line) {
  const call: Call = {
    ...blankCall({
      title: "",
      scene: { situation: "Move an appointment", listener: "Receptionist" },
    }),
    durationMs: 3000,
    status: "complete",
    turns: [
      { id: "day", speaker: "you", text, startMs: 100, endMs: 1000 },
      { id: "reply", speaker: "partner", text: reply, startMs: 1100, endMs: 2000 },
    ],
    review: {
      model: luna,
      language: "en",
      version,
      state: "complete",
      checked: [[0, 3000]],
      missing: [],
      videoFrames: [],
      findings: [],
    },
  };
  const citation = { turnId: "day", quote: text, evidenceId: "reply", evidenceQuote: reply };
  const finding: Finding = {
    ...citation,
    startMs: 100,
    endMs: 1000,
    kind: "clarity",
    strategy: "detail",
    explanation: objection,
    suggestion: "",
  };
  const rating: Verdict = { ...citation, rating: "no", reason: "You left out the time." };
  return {
    call,
    rating,
    finding,
    findings(patch: Partial<Finding> = {}, saved = false) {
      return supported(
        call,
        { findings: [{ ...finding, ...patch }], videoFrames: [] },
        luna,
        0,
        3000,
        saved ? version : undefined,
      ).findings;
    },
    outcome(patch: Partial<Verdict> = {}, kind: "goal" | "clarity" | "relevance" = "clarity") {
      return verdict(call, { ...rating, ...patch }, kind, version);
    },
  };
}

it("leaves claims from unknown archived review versions unread", () => {
  const e = exchange(confirmation, 99);
  expect(e.outcome({ rating: "yes", reason: "You specified a time." })).toBeUndefined();
});

it.each([confirmation, ...examples.routine])(
  "never treats a routine reply as a misunderstanding in %s",
  (reply) => {
    const e = exchange(reply);
    expect(e.findings()).toEqual([]);
    expect(e.findings({}, true)).toEqual([]);
    expect(e.outcome()).toBeUndefined();
  },
);

it.each(examples.requests)("retains only the listener’s own request in %s", (reply) => {
  const e = exchange(reply);
  expect(e.findings()).toEqual([{ ...e.finding, explanation: reply }]);
  expect(e.outcome()).toEqual({ ...e.rating, reason: reply });
  expect(e.outcome({ rating: "yes", reason: "You gave the day." })).toBeUndefined();
  expect(e.outcome({}, "goal")).toBeUndefined();
  expect(e.outcome({}, "relevance")).toBeUndefined();
  e.call.turns.push({
    id: "repair",
    speaker: "you",
    text: "Next Thursday.",
    startMs: 2050,
    endMs: 2700,
  });
  expect(e.findings()).toHaveLength(1);
  expect(e.outcome()).toBeUndefined();
});

it.each([
  ["goal", "I still need the name."],
  ["relevance", "That isn’t what I asked."],
] as const)("requires the final reply to support this specific outcome for %s", (kind, reply) => {
  const e = exchange(reply);
  expect(e.outcome({ rating: "partly" }, kind)?.reason).toBe(reply);
  expect(e.outcome()).toBeUndefined();
  expect(e.findings()).toEqual([]);
});

it("rejects fabricated, detached or truncated citations on either speaker", () => {
  const e = exchange("Please repeat the amount, not the date.");
  for (const patch of [
    { quote: undefined },
    { quote: "Friday" },
    { evidenceQuote: undefined },
    { evidenceQuote: "Could you repeat?" },
    { evidenceId: "" },
    { evidenceId: "later" },
    { evidenceId: "day" },
    { turnId: "reply" },
  ]) {
    expect(e.findings(patch)).toEqual([]);
    expect(e.outcome(patch)).toBeUndefined();
  }
  const drop = exchange("Please do not say please repeat the amount.");
  expect(drop.findings({ evidenceQuote: "please repeat the amount" })).toEqual([]);
  e.call.turns.push({
    speaker: "you",
    text: "I meant next week.",
    id: "other",
    startMs: 1010,
    endMs: 1080,
  });
  expect(e.findings()).toEqual([]);
  expect(e.outcome({ rating: "yes", reason: "The listener confirmed the day." })).toBeUndefined();
});

it("keeps positive observations tied to the cited pair and filters unsupported claims", () => {
  const e = exchange(confirmation);
  const positive = { rating: "yes" as const, reason: "You gave the day and time." };
  const success = {
    kind: "success" as const,
    strategy: "none" as const,
    explanation: positive.reason,
  };
  expect(e.outcome(positive)?.reason).toBe(positive.reason);
  expect(e.findings(success)).toHaveLength(1);
  e.call.turns.push({
    speaker: "you",
    text: "I owe 20 €.",
    id: "other",
    startMs: 2050,
    endMs: 2700,
  });
  for (const reason of [
    objection,
    "You left out the time.",
    "Your voice sounded nervous.",
    "Your stutter was obvious.",
    "You mentioned 20 €.",
    "تكلّمت بوضوح.",
    "You said “Thursday”.",
    "You\u202egave the time.",
  ]) {
    expect(e.outcome({ ...positive, reason }), reason).toBeUndefined();
    expect(e.findings({ ...success, explanation: reason }), reason).toEqual([]);
  }
  const unlinked = { evidenceId: "", evidenceQuote: "" };
  expect(
    e.outcome({ ...positive, ...unlinked, reason: "The receptionist agreed." }),
  ).toBeUndefined();
  expect(e.findings({ ...success, ...unlinked, explanation: "The receptionist agreed." })).toEqual(
    [],
  );
  if (!e.call.review) throw new Error("Missing review");
  e.call.review.language = "ar";
  expect(e.outcome({ ...positive, reason: "حددت اليوم والساعة." })?.rating).toBe("yes");
  for (const reason of ["تردّدت عند ذكر اليوم.", "طلب منك إعادة الساعة.", "لم تحدّد الساعة."])
    expect(e.outcome({ ...positive, reason }), reason).toBeUndefined();
});

it("reconstructs only safe legacy citations while reopening, never for fresh evidence", () => {
  const reply = "Could you clarify which Thursday?";
  const e = exchange(reply, 1);
  const old = { evidenceQuote: undefined };
  expect(e.findings(old)).toEqual([]);
  expect(e.findings(old, true)).toEqual([{ ...e.finding, explanation: reply }]);
  expect(e.findings({ evidenceQuote: "Could you clarify" }, true)).toEqual([]);
  expect(exchange(confirmation, 1).findings(old, true)).toEqual([]);
  const uncited = { quote: undefined, evidenceId: undefined, evidenceQuote: undefined };
  expect(e.outcome(uncited)).toBeUndefined();
  const good = { ...uncited, rating: "yes" as const, reason: "You gave the day." };
  expect(e.outcome(good)?.rating).toBe("yes");
  expect(exchange(reply, 2).outcome(good)).toBeUndefined();
});

it.each(examples.excluded)(
  "never attributes an unsupported clarification to the speaker in %s",
  (reply, quote) => {
    const e = exchange(reply);
    for (const evidenceQuote of [quote, reply]) {
      expect(e.findings({ evidenceQuote })).toEqual([]);
      expect(e.outcome({ evidenceQuote })).toBeUndefined();
    }
  },
);

it.each(examples.confirmed)("requires the actual reply for positive clarity in %s", (reply) => {
  const e = exchange(reply);
  const yes = { rating: "yes" as const, reason: "You gave the day." };
  expect(e.outcome(yes)?.evidenceQuote).toBe(reply);
  const alone = { ...yes, evidenceId: "", evidenceQuote: "" };
  expect(e.outcome(alone, "goal")?.rating).toBe("yes");
  expect(e.outcome(alone)).toBeUndefined();
  expect(e.outcome({ ...yes, evidenceId: "later" })).toBeUndefined();
  expect(e.outcome({ ...yes, evidenceQuote: "Sounds great." })).toBeUndefined();
});

it.each([
  ["goal", "I still need the time."],
  ["relevance", "That isn't what I asked."],
] as const)("does not turn a dropped connection into a negative %s", (kind, evidenceQuote) => {
  const e = exchange(`${evidenceQuote} Could you repeat it? The line broke up.`);
  expect(e.outcome({ evidenceQuote }, kind)).toBeUndefined();
});

it.each([
  ["en", "The employee confirmed the time."],
  ["en", "The front desk confirmed it."],
  ["ar", "حدّدت اليوم وأكد الموظف الموعد."],
  ["ar", "أكدت الموظفة الموعد."],
  ["ar", "وافق موظف الاستقبال على الساعة."],
  ["ar", "أكّد محاورك الموعد."],
] as const)("requires the actual reply for a claim about a listener in %s", (language, reason) => {
  const e = exchange(confirmation);
  if (!e.call.review) throw new Error("Missing review");
  e.call.review.language = language;
  const yes = { rating: "yes" as const, reason };
  const alone = { evidenceQuote: "", evidenceId: "" };
  expect(e.outcome({ ...yes, ...alone })).toBeUndefined();
  expect(e.outcome(yes)?.rating).toBe("yes");
  expect(e.findings({ ...alone, kind: "success", strategy: "none", explanation: reason })).toEqual(
    [],
  );
});
