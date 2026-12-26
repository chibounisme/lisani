import { expect, it } from "vitest";
import { type HistoryItem, practiceTitles, title } from "./history";

const base = { durationMs: 12000, speechMs: 9000, gaps: 0, wpm: 55, followUp: false };
it("preserves labels for archived sessions and AI conversations", () => {
  const entry = {
    id: 1,
    createdMs: 1,
    summary: { ...base, exercise: "conversation-release", language: "English" as const },
    hasAudio: false,
    hasText: false,
  } satisfies HistoryItem;
  expect(title(entry)).toBe("Ship or wait? · AI conversation");
  const archived = { ...entry.summary, durationMs: null, speechMs: null, gaps: null, wpm: null };
  expect(title({ ...entry, summary: archived, hasText: true })).toBe(
    "Ship or wait? · AI conversation",
  );
  for (const [exercise, label] of [
    ["call", "Move an appointment"],
    ["drill-call", "Practice call"],
    ["drill-verse", "Read a verse"],
    ["conversation-discussion", "A difference of opinion · AI conversation"],
    ["conversation-plans", "Say what works for you · AI conversation"],
    ["conversation-boundary", "Say no to a friend · AI conversation"],
    ["conversation-personal", "Saved practice"],
    ["conversation-introduction", "Your first call · AI conversation"],
    ["retry-personal", "Saved practice · Solo retry"],
  ] as const)
    expect(title({ ...entry, summary: { ...entry.summary, exercise } })).toBe(label);
  expect(title({ ...entry, summary: { ...entry.summary, exercise: "drill-audience" } })).toBe(
    "Switch audiences",
  );
});

it("switches current and archived titles without changing the saved exercise or partner language", () => {
  const entry = {
    id: 5,
    createdMs: 100,
    summary: { ...base, exercise: "conversation-interview", language: "Spanish" as const },
    hasAudio: false,
    hasText: false,
  };
  expect(title(entry, "ar")).toBe("مقابلة عمل · محادثة مع الذكاء الاصطناعي");
  expect(title(entry, "en")).toBe("Job interview · AI conversation");
  expect(practiceTitles(entry, "ar").heading).toBe("مقابلة عمل");
  expect(practiceTitles(entry, "en").heading).toBe("Job interview");
  expect(entry.summary).toMatchObject({ exercise: "conversation-interview", language: "Spanish" });
  const archived = { ...entry, summary: { ...entry.summary, exercise: "retry-drill-verse" } };
  expect(title(archived, "ar")).toBe("قراءة بيت من الشعر · إعادة المحاولة بمفردك");
  expect(title(archived, "en")).toBe("Read a verse · Solo retry");
  expect(title({ ...entry, summary: null }, "ar")).toBe("ملخّص غير مقروء");
});
