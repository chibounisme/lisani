import type { Page } from "@playwright/test";
import { scenarios } from "../../src/conversation/scenarios";
import { astra, blankCall, type Call, type Reviewer } from "../../src/records/call";
import { outline } from "../../src/records/summary";
import { openDesktop } from "../support/desktop";

export function example(n: number, patch: Partial<Call> = {}, model: Reviewer = astra): Call {
  const scene = scenarios[0];
  const missed = n === 2;
  const french = patch.language === "French";
  const quote = missed
    ? "The usual size, please."
    : french
      ? "Un petit café, s’il vous plaît."
      : "A small coffee, please.";
  const evidenceQuote = missed
    ? "I still need a size. Do you mean small or large?"
    : french
      ? "Un petit café, c’est parti."
      : "One small coffee, coming right up.";
  const proof = { turnId: "size", quote, evidenceId: "reply", evidenceQuote };
  const gaps = Array.from({ length: n % 3 }, (_, i) => ({
    startMs: 500 + i * 1000,
    endMs: 900 + i * 1000,
  }));
  return {
    ...blankCall({ title: scene.en, scene: scene.scene }),
    id: `case-${n}`,
    createdMs: Date.UTC(2026, 0, n, 8, 30),
    durationMs: 11000,
    language: "English",
    status: "complete",
    speechMs: 6000 - 400 * gaps.length,
    ease: n === 2 ? "hard" : "easy",
    turns: [
      {
        id: "p",
        speaker: "partner",
        text: french ? "Vous désirez ?" : "What would you like?",
        startMs: 0,
        endMs: 2000,
      },
      {
        id: "order",
        speaker: "you",
        text: french || patch.language === "Mixed" ? "Un café, merci." : "A coffee please.",
        startMs: 2000,
        endMs: 5000,
      },
      { id: proof.turnId, speaker: "you", text: quote, startMs: 5000, endMs: 8000 },
      {
        id: proof.evidenceId,
        speaker: "partner",
        text: evidenceQuote,
        startMs: 8000,
        endMs: 11000,
      },
    ],
    measures: [{ kind: "speech", startMs: 2000, endMs: 8000 }],
    measured: [
      {
        startMs: 2000,
        endMs: 5000,
        turnId: "order",
        delivery: {
          signal: "usable",
          speechMs: 3000 - 400 * gaps.length,
          spanMs: 3000,
          gaps,
          pitchChange: null,
          ending: null,
        },
      },
      {
        startMs: 5000,
        endMs: 8000,
        turnId: "size",
        delivery: {
          signal: "usable",
          speechMs: 3000,
          spanMs: 3000,
          gaps: [],
          pitchChange: null,
          ending: null,
        },
      },
    ],
    ranges: {
      partner: [
        [0, 2000],
        [8000, 11000],
      ],
      you: [[2000, 8000]],
      camera: [],
    },
    review: {
      model,
      version: 2,
      state: "complete",
      language: "en",
      checked: [[0, 11000]],
      audioRanges: model === astra ? [[2000, 8000]] : [],
      missing: [],
      videoFrames: [],
      findings: [],
      goal: {
        ...proof,
        rating: missed ? "no" : "yes",
        reason: missed ? evidenceQuote : "The barista confirmed your order.",
      },
      clarity: {
        ...proof,
        rating: missed ? "partly" : "yes",
        reason: missed ? evidenceQuote : "You specified the size.",
      },
    },
    ...patch,
  };
}

export async function seed(page: Page, calls: Call[]) {
  await openDesktop(page);
  await page.evaluate(
    async (records) => {
      for (const args of records) {
        await window.archiveNative("archive_create", args);
        await window.archiveNative("archive_append", {
          id: args.id,
          chunks: (["you", "partner"] as const).flatMap((track) =>
            args.meta.ranges[track].map(([atMs, endMs]) => {
              const durationMs = endMs - atMs;
              return { track, atMs, durationMs, data: btoa("\0".repeat(durationMs * 32)) };
            }),
          ),
        });
      }
    },
    calls.map((meta) => ({ id: meta.id, meta, summary: outline(meta) })),
  );
}
