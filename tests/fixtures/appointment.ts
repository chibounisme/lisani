import type { Page } from "@playwright/test";
import { scenarios } from "../../src/conversation/scenarios";
import type { Language } from "../../src/i18n/languages";
import { astra, blankCall, type Call, type Verdict } from "../../src/records/call";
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

function recording(turns: Call["turns"]): Call["ranges"] {
  const ranges: Call["ranges"] = { you: [], partner: [], camera: [] };
  for (const t of turns) ranges[t.speaker].push([t.startMs, t.endMs]);
  return ranges;
}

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
  const question = turns[4],
    answer = turns[5],
    reply = turns[6];
  if (!question || !answer || !reply) throw new Error("Missing appointment exchange");
  const missed = index === 2 || index === 4;
  if (missed) {
    answer.text = ar
      ? "يمكن نهار الجمعة، ما نعرفش الساعة."
      : "Maybe Friday. I’m not sure what time.";
    reply.text = ar
      ? "ما اتّفقناش على الساعة. تقصد الصباح وإلا العشيّة؟"
      : "I still need a time. Do you mean morning or afternoon?";
  }
  const goal: Verdict = {
    rating: missed ? "partly" : "yes",
    turnId: answer.id,
    quote: answer.text,
    evidenceId: reply.id,
    evidenceQuote: reply.text,
    reason: missed
      ? reply.text
      : ar
        ? "حدّدت اليوم والساعة وأكّد محاورك الموعد."
        : "You gave a day and time. The receptionist confirmed both.",
  };
  const ranges = recording(turns);
  const answers = turns.filter((t) => t.speaker === "you");
  const empty = { evidenceId: "", suggestion: "", explanation: "" };
  return {
    ...blankCall({ title: scenario[language], scene: scenario.scene }),
    id: `appointment-${index}`,
    createdMs: Date.UTC(2026, 11, 2 + index * 3, 9, 18 + index),
    status: "complete",
    durationMs: 30000,
    turns,
    language: ar ? "Tunisian Arabic" : "English",
    speechMs: answers.reduce((total, t) => total + t.endMs - t.startMs - 550, 0),
    ease: index < 3 ? "hard" : index < 5 ? "mixed" : "easy",
    ranges,
    measures: answers.map(({ startMs, endMs }) => ({ kind: "speech", startMs, endMs })),
    measured: answers.map(({ id, startMs, endMs }) => ({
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
      version: 2,
      state: "complete",
      language,
      checked: [[0, 30000]],
      missing: [],
      audioRanges: ranges.you,
      videoFrames: [],
      goal,
      clarity: {
        ...goal,
        reason: missed
          ? reply.text
          : ar
            ? "حدّدت يوم الخميس والساعة العاشرة."
            : "You specified Thursday at ten.",
      },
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
          evidenceId: question.id,
          evidenceQuote: question.text,
          quote: ar ? "آخر الجمعة" : "the end of the week",
          strategy: "detail",
          explanation: question.text,
        },
        ...(missed
          ? []
          : [
              {
                ...empty,
                turnId: answer.id,
                kind: "success" as const,
                startMs: 20300,
                endMs: 24100,
                evidenceId: reply.id,
                evidenceQuote: reply.text,
                quote: ar ? "الخميس مع العشرة" : "Thursday at ten",
                explanation: goal.reason,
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
          for (let i = 0; i < pcm.length; i += 1600)
            pcm.fill(1000 + ((i * 17) % 22000), i, i + 1600);
          const bytes = new Uint8Array(pcm.buffer);
          let raw = "";
          for (let i = 0; i < bytes.length; i += 16000)
            raw += String.fromCharCode(...bytes.subarray(i, i + 16000));
          return { track: turn.speaker, atMs: turn.startMs, durationMs, data: btoa(raw) };
        });
        await window.archiveNative("archive_append", { id: args.id, chunks });
      }
    },
    calls.map((call) => {
      const meta = { ...call, ranges: recording(call.turns) };
      if (call.review?.audioRanges === call.ranges.you)
        meta.review = { ...call.review, audioRanges: meta.ranges.you };
      return { id: call.id, meta, summary: outline(meta) };
    }),
  );
}
