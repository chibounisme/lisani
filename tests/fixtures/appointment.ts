import type { Page } from "@playwright/test";
import { scenarios } from "../../src/conversation/scenarios";
import type { Language } from "../../src/i18n/languages";
import { astra, blankCall, type Call } from "../../src/records/call";
import { outline } from "../../src/records/summary";
import { openDesktop } from "../support/desktop";

const dialogue = [
  [0, 2400, "Good morning. How can I help?", "صباح الخير، شنوّة نجم نعاونك؟"],
  [
    3400,
    7650,
    "I have an appointment on Tuesday. I’d like to change it.",
    "عندي موعد نهار الثلاثاء، نحب نبدّلو.",
  ],
  [8300, 10100, "Of course. When would suit you?", "وقتاش يواتيك؟"],
  [11900, 16200, "Could we move it to the end of the week?", "ينجّم يكون في آخر الجمعة؟"],
  [16900, 19100, "Which day do you mean, Thursday or Friday?", "تقصد الخميس وإلا الجمعة؟"],
  [20300, 24600, "Thursday at ten, please.", "الخميس مع العشرة، يعيشك."],
  [
    25000,
    28800,
    "All right, I’ve moved it to Thursday at ten. See you then.",
    "بدّلتلك الموعد للخميس مع العشرة. نستنّاو فيك.",
  ],
] as const;
export function appointment(language: Language, index: number): Call {
  const ar = language === "ar";
  const scenario = scenarios[1];
  const turns: Call["turns"] = dialogue.map(([startMs, endMs, en, arabic], i) => ({
    startMs,
    endMs,
    id: `turn-${i}`,
    speaker: i % 2 ? ("you" as const) : ("partner" as const),
    text: ar ? arabic : en,
  }));
  const missed = index === 2 || index === 4;
  if (missed && turns[5] && turns[6]) {
    turns[5].text = ar
      ? "يمكن نهار الجمعة، ما نعرفش الساعة."
      : "Maybe Friday. I’m not sure what time.";
    turns[6].text = ar ? "عيّطلنا كي تختار الساعة." : "Call us back when you know the time.";
  }
  const summary = {
    rating: "yes" as const,
    turnId: "turn-5",
    reason: ar
      ? "حدّدت اليوم والساعة وأكّد محاورك الموعد."
      : "You gave a day and time. The receptionist confirmed both.",
  };
  const empty = { evidenceId: "", suggestion: "", explanation: "" };
  return {
    ...blankCall({ title: scenario[language], scene: scenario.scene }),
    id: `appointment-${index}`,
    createdMs: Date.UTC(2026, 11, 2 + index * 3, 9, 18 + index),
    status: "complete",
    durationMs: 30000,
    turns,
    language: ar ? "Tunisian Arabic" : "English",
    speechMs: 10900,
    ease: index < 3 ? "hard" : index < 5 ? "mixed" : "easy",
    ranges: { you: [[0, 30000]], partner: [[0, 30000]], camera: [] },
    measures: turns
      .filter((t) => t.speaker === "you")
      .map(({ startMs, endMs }) => ({ kind: "speech", startMs, endMs })),
    measured: turns
      .filter((t) => t.speaker === "you")
      .map(({ id, startMs, endMs }) => ({
        turnId: id,
        startMs,
        endMs,
        delivery: {
          signal: "usable",
          speechMs: endMs - startMs - 550,
          spanMs: endMs - startMs,
          gaps: [{ startMs: 1350, endMs: 1900 }],
          pitchChange: null,
          ending: { startMs: endMs - startMs - 1100, endMs: endMs - startMs, differenceDb: -3.2 },
        },
      })),
    review: {
      model: astra,
      version: 1,
      state: "complete",
      language,
      checked: [[0, 30000]],
      missing: [],
      audioRanges: [[0, 30000]],
      videoFrames: [],
      goal: missed
        ? {
            ...summary,
            rating: "partly",
            reason: ar ? "لم تتّفقا على ساعة محدّدة." : "You didn’t settle on a time.",
          }
        : summary,
      clarity: missed
        ? {
            ...summary,
            rating: "partly",
            reason: ar ? "ذكرت اليوم دون تحديد الساعة." : "You named a day but left the time open.",
          }
        : summary,
      findings: [
        {
          ...empty,
          turnId: "turn-1",
          kind: "restart",
          startMs: 3420,
          endMs: 4100,
          quote: ar ? "عندي" : "I have",
        },
        {
          ...empty,
          turnId: "turn-3",
          kind: "clarity",
          startMs: 12700,
          endMs: 15700,
          evidenceId: "turn-4",
          quote: ar ? "آخر الجمعة" : "the end of the week",
          strategy: "detail",
          explanation: ar
            ? "سألك محاورك أيّ يوم تقصد بآخر الأسبوع."
            : "The receptionist had to ask which day you meant by the end of the week.",
        },
        ...(missed
          ? []
          : [
              {
                ...empty,
                turnId: "turn-5",
                kind: "success" as const,
                startMs: 20300,
                endMs: 24100,
                evidenceId: "turn-6",
                quote: ar ? "الخميس مع العشرة" : "Thursday at ten",
                explanation: summary.reason,
              },
            ]),
      ],
    },
  };
}

export async function appointments(
  page: Page,
  language: Language = "en",
  count = 1,
  prepare?: (call: Call) => void,
) {
  await page.clock.install();
  await page.addInitScript((appLanguage) => {
    localStorage.setItem("lisani.preferences.v1", JSON.stringify({ appLanguage, informed: true }));
  }, language);
  await openDesktop(page);
  const calls = Array.from({ length: count }, (_, idx) => appointment(language, idx + 1));
  for (const call of calls) prepare?.(call);
  await page.evaluate(
    async (entries) => {
      for (const args of entries) {
        await window.archiveNative("archive_create", args);
        const chunks = args.meta.turns.map((turn) => {
          const durationMs = turn.endMs - turn.startMs;
          const pcm = new Int16Array(durationMs * 16);
          for (let i = 0; i < pcm.length; i++)
            pcm[i] = Math.sin(i / 30) * Math.sin(i / 2100) * Math.cos(i / 6500) * 25000;
          const bytes = new Uint8Array(pcm.buffer);
          let raw = "";
          for (let i = 0; i < bytes.length; i += 16000)
            raw += String.fromCharCode(...bytes.subarray(i, i + 16000));
          return { track: turn.speaker, atMs: turn.startMs, durationMs, data: btoa(raw) };
        });
        await window.archiveNative("archive_append", { id: args.id, chunks });
      }
    },
    calls.map((call) => ({
      id: call.id,
      meta: {
        ...call,
        ranges: {
          you: call.turns.filter((t) => t.speaker === "you").map((t) => [t.startMs, t.endMs]),
          partner: call.turns
            .filter((t) => t.speaker === "partner")
            .map((t) => [t.startMs, t.endMs]),
          camera: [],
        },
      },
      summary: outline(call),
    })),
  );
}
