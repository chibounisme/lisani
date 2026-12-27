import { afterEach, beforeEach, vi } from "vitest";
import type { LiveChunk } from "../../src/live/session";
import { append, persist } from "../../src/records/archive";
import { Journal } from "../../src/records/journal";

vi.mock("../../src/records/archive", () => ({ append: vi.fn(), persist: vi.fn() }));

export const tick = (ms = 500) => vi.advanceTimersByTimeAsync(ms);

export function setupJournal() {
  const media = vi.mocked(append);
  const save = vi.mocked(persist);

  beforeEach(() => {
    vi.useFakeTimers();
    media.mockReset().mockResolvedValue(undefined);
    save.mockReset().mockResolvedValue(undefined);
  });
  afterEach(() => {
    vi.useRealTimers();
  });
  return { media, save };
}

export function start() {
  const trouble = vi.fn();
  const scene = { situation: "Book a table", listener: "Host" };
  return { journal: new Journal({ title: "", scene }, trouble), trouble };
}
export function chunk(
  atMs: number,
  durationMs: number,
  track: LiveChunk["track"] = "you",
): LiveChunk {
  return { atMs, durationMs, track, data: "data" };
}
