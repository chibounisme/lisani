import { createElement as element } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { scenarios } from "../conversation/scenarios";
import { AppLanguage } from "../i18n/useI18n";
import { astra, type Outline } from "../records/call";
import { entries, search } from "./entries";
import { History } from "./History";
import type { HistoryItem } from "./legacy/history";
import { review } from "./legacy/messages/review";
import { messages } from "./messages";
import { Stats } from "./Stats";
import { statsCopy } from "./stats/messages";

const coffee = scenarios[0];
function call(createdMs: number): Outline {
  return {
    id: String(createdMs),
    createdMs,
    scene: coffee.scene,
    title: coffee.en,
    status: "complete",
    language: "Arabic",
    durationMs: 90_000,
    video: true,
    speechMs: 10_000,
    firstLine: "أودّ قهوة بدون سُكّر",
    result: { state: "complete", model: astra, version: 1 },
    goal: "yes",
    goalAt: 5100,
    clarity: "no",
    clarityAt: 12_000,
  };
}
const saved: HistoryItem = { id: 1, createdMs: 2, summary: null, hasAudio: false, hasText: false };
const noop = () => {};

it("combines both histories newest first, including unreadable practices and colliding ids", () => {
  const rows = entries([call(1), call(3)], [saved], "ar");
  expect(rows.map((r) => r.key)).toEqual(["call-3", "practice-1", "call-1"]);
  expect(rows[0]?.name).toBe(coffee.ar);
  expect(rows[0]?.language).toBe("العربية");
  expect(search(rows, "سكر قهوة")).toHaveLength(2);
  expect(search(rows, "coffee ARABIC")).toHaveLength(0);
  expect(search(rows, "coffee   العربية")).toHaveLength(2);
  expect(search(rows, "   ")).toBe(rows);
});

it("preserves custom wording and allows accent-insensitive search", () => {
  const item = {
    ...call(1),
    title: "Échange à Tunis",
    scene: { listener: "Amira", situation: "Suivi" },
  };
  const rows = entries([item], [], "ar");
  expect(rows[0]?.name).toBe(item.title);
  expect(search(rows, "amiRA echange Tunis")).toEqual(rows);
});

it("keeps Tunisian Arabic distinct and leaves unrecognized language labels out of History", () => {
  const calls = ["ar", "ar-TN", "aeb", "Tunisian Arabic", "unknown language label"].map(
    (language, index) => ({ ...call(index + 1), language }),
  );
  const rows = entries(calls, [], "ar");
  expect(search(rows, "العربية التونسية")).toHaveLength(3);
  expect(rows.at(-1)?.language).toBe("العربية");
  expect(rows[0]?.language).toBe("");
  expect(entries(calls, [], "en")[3]?.language).toBe("Tunisian Arabic");
});

it("labels retries in the current language and keeps the retry prompt out of search", () => {
  const original = call(1);
  const retry = {
    ...call(2),
    parentId: original.id,
    title: "Another reply",
    scene: { ...original.scene, situation: "Repeat your last line. Partner: Déjà vu?" },
  };
  const rows = entries([retry, original], [], "ar");
  expect(rows.map((row) => row.name)).toEqual([coffee.ar, coffee.ar]);
  expect(search(rows, coffee.ar)).toEqual(rows);
  expect(search(rows, "deja")).toEqual([]);
  expect(search(rows, "Another reply")).toEqual([]);
  expect(entries([retry], [], "ar")[0]?.name).toBe(messages.ar.linked);
  expect(entries([retry, original], [], "en")[0]?.name).toBe(coffee.en);
  const custom = {
    ...original,
    scene: { listener: "Amira", situation: "Suivi" },
    title: "Café à Tunis",
  };
  expect(entries([retry, custom], [], "ar")[0]?.name).toBe(custom.title);
});

it("uses the matching call count to choose Arabic singular, dual and plural forms", () => {
  const { coverage, insight } = statsCopy.ar;
  expect(coverage(0, 0)).toBe("0 من أصل 0 مكالمة مطابقة");
  expect(coverage(1, 1)).toBe("مكالمة واحدة مطابقة");
  expect(coverage(1, 2)).toBe("1 من أصل مكالمتين مطابقتين");
  expect(coverage(3, 4)).toBe("3 من أصل 4 مكالمات مطابقة");
  expect(insight.goal(2, 11)).toBe("حقّقت هدفك في 2 من أصل 11 مكالمة.");
  expect(insight.ease(0, 100)).toBe("كان الكلام مريحًا لك في 0 من أصل 100 مكالمة.");
  expect(insight.clarity(2, 1003)).toContain("1,003 مكالمات");
  expect(statsCopy.en.coverage(1, 1)).toBe("One matching call");
});

it("keeps the direction of pitch and level changes in saved reviews", () => {
  expect(review.en.pitchChange(true, "2.4")).toBe("Pitch rose about 2.4 semitones.");
  expect(review.ar.pitchChange(false, "2.4")).toBe("انخفضت طبقة الصوت بنحو 2.4 من أنصاف النغمات.");
  expect(review.en.levelChange(false, "3")).toBe("About 3 dB quieter than earlier speech.");
  expect(review.ar.levelChange(true, "3")).toBe(
    "مستوى الصوت أعلى بنحو 3 ديسيبل مقارنة بما سبق من الكلام.",
  );
});

it("renders a localized, offline history without exposing transcript text or English preset titles", () => {
  const rows = entries([call(1)], [], "ar");
  const html = renderToStaticMarkup(
    element(
      AppLanguage.Provider,
      { value: "ar" },
      element(History, {
        rows,
        hasEntries: true,
        online: false,
        query: "",
        setQuery: noop,
        remove: noop,
        visit: noop,
        practice: noop,
      }),
    ),
  );
  expect(html).toContain(coffee.ar);
  expect(html).not.toContain(coffee.en);
  expect(html).not.toContain("سُكّر");
  expect(html).toContain(messages.ar.showExcerpts);
  expect(html).not.toContain("aria-pressed");
  expect(html).toContain(messages.ar.offline);
  expect(html).toContain(messages.ar.clear);
  expect(html).toContain('data-entry="call-1"');
  expect(html).toContain("1:30");
});

it("starts with one supported insight and links both the latest example and counterexample", () => {
  const calls: Outline[] = [
    call(1),
    { ...call(2), goal: "no" },
    call(3),
    { ...call(4), parentId: "3" },
  ];
  const view = element(Stats, { calls, open: noop, practice: noop });
  const html = renderToStaticMarkup(view);
  expect(html).toContain("2 of 3 calls");
  expect(html).toContain("Goal not met");
  expect(html).toContain('data-entry="call-2"');
  expect(html).toContain('data-entry="call-3"');
  expect(html).not.toContain('data-entry="call-1"');
  expect(html).not.toContain('data-entry="call-4"');
  expect(html).toContain("0:05");
  expect(html).not.toContain("0:12");
  const ar = renderToStaticMarkup(element(AppLanguage.Provider, { value: "ar" }, view));
  expect(ar).toContain(coffee.ar);
  expect(ar).toContain("لم يتحقّق الهدف");
  expect(ar).toContain("2 من أصل 3");
});
