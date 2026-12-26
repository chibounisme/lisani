import type { Page } from "@playwright/test";
import { scenarios } from "../../src/conversation/scenarios";
import { astra, blankCall, type Call } from "../../src/records/call";
import { outline } from "../../src/records/summary";
import { openDesktop } from "../support/desktop";

export function example(n: number, patch: Partial<Call> = {}): Call {
  const scene = scenarios[0];
  const gaps = Array.from({ length: n % 3 }, (_, i) => ({
    startMs: 500 + i * 1000,
    endMs: 900 + i * 1000,
  }));
  return {
    ...blankCall({ title: scene.en, scene: scene.scene }),
    id: `case-${n}`,
    createdMs: Date.UTC(2026, 0, n, 8, 30),
    durationMs: 8000,
    language: "English",
    status: "complete",
    speechMs: 5000,
    ease: n === 2 ? "hard" : "easy",
    turns: [
      { id: "p", speaker: "partner", text: "What would you like?", startMs: 0, endMs: 2000 },
      { id: "order", speaker: "you", text: "A coffee please.", startMs: 2000, endMs: 5000 },
      { id: "size", speaker: "you", text: "A small one, please.", startMs: 5000, endMs: 8000 },
    ],
    measured: [
      {
        startMs: 2000,
        endMs: 8000,
        turnId: "order",
        delivery: {
          signal: "usable",
          speechMs: 5000,
          spanMs: 6000,
          gaps,
          pitchChange: null,
          ending: null,
        },
      },
    ],
    ranges: { partner: [[0, 2000]], you: [[2000, 8000]], camera: [] },
    review: {
      model: astra,
      version: 1,
      state: "complete",
      language: "en",
      checked: [[0, 8000]],
      missing: [],
      videoFrames: [],
      findings: [],
      goal: { turnId: "order", rating: n === 2 ? "no" : "yes", reason: "Asked for coffee." },
      clarity: { turnId: "size", rating: n === 2 ? "partly" : "yes", reason: "Specified a size." },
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
          chunks: [
            { track: "you", atMs: 2000, durationMs: 6000, data: btoa("\0".repeat(6000 * 32)) },
            { track: "partner", atMs: 0, durationMs: 2000, data: btoa("\0".repeat(2000 * 32)) },
          ],
        });
      }
    },
    calls.map((meta) => ({ id: meta.id, meta, summary: outline(meta) })),
  );
}
