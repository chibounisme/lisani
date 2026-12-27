import { expect, it } from "vitest";
import { chunk, setupJournal, start, tick } from "../../tests/fixtures/journal";
import { alignTurns } from "./alignment";
import { blankCall, type Range, type Turn } from "./call";
import { addRange } from "./intervals";

const { media, save } = setupJournal();
const timing = (turns: Turn[]) => turns.map((t) => [t.startMs, t.endMs]);

function fresh() {
  const call = blankCall({ title: "", scene: { situation: "Scheduling", listener: "Host" } });
  call.durationMs = 31180;
  call.ranges = { you: [[0, 31180]], partner: [[4, 30584]], camera: [] };
  call.partnerSpeech = [
    [1204, 2944],
    [9264, 11364],
    [17404, 20364],
    [26624, 27404],
    [27584, 29564],
  ];
  const speech: Range[] = [
    [3800, 4300],
    [4520, 7220],
    [7440, 7880],
    [12280, 13660],
    [13880, 14320],
    [14580, 15860],
    [21160, 21600],
    [21900, 23220],
    [23660, 24180],
  ];
  call.measures = speech.map(([startMs, endMs]) => ({ kind: "speech", startMs, endMs }));
  const captions: Range[] = [
    [400, 2400],
    [4800, 9000],
    [8400, 10600],
    [13200, 16400],
    [16600, 19200],
    [22000, 25200],
    [25600, 28600],
  ];
  call.turns = captions.map(([startMs, endMs], i) => {
    const first = i === 3 ? "يوم" : "On";
    const last = i === 3 ? " الخميس." : " Thursday.";
    const middle = i === 1 ? 8400 : i === 2 ? 8800 : 0;
    return {
      id: String(i),
      speaker: i % 2 ? "you" : "partner",
      startMs,
      endMs,
      text: first + (middle ? " this" : "") + last,
      fragments: [
        { text: first, startMs, endMs: startMs + 200 },
        ...(middle ? [{ text: " this", startMs: middle, endMs: middle + 200 }] : []),
        { text: last, startMs: endMs - 200, endMs },
      ],
    };
  });
  return call;
}

it("aligns consistent input and playout delays only in the final save, without moving a sample", async () => {
  const { journal } = start();
  const source = fresh();
  for (const t of source.turns)
    for (const part of t.fragments ?? []) journal.caption({ ...part, speaker: t.speaker });
  for (let at = 0; at < source.durationMs; at += 20) {
    journal.chunk(chunk(at, 20));
    journal.level({
      speech: source.measures.some((m) => m.startMs <= at && at < m.endMs),
      level: 0.5,
      levels: [],
      clipping: false,
      analyzedMs: at + 20,
      interrupted: false,
      recordingId: 1,
    });
  }
  journal.chunk(chunk(4, 30580, "partner"));
  for (const [a, b] of source.partnerSpeech ?? []) journal.partnerAudio(a, b);
  await tick();
  const live = save.mock.calls.at(-1)?.[0];
  expect(timing(live?.turns ?? [])).toEqual(timing(source.turns));
  const saved = await journal.finish(source.durationMs, true);
  expect(timing(saved.turns)).toEqual([
    [1204, 3204],
    [3800, 8000],
    [9264, 11464],
    [12280, 15860],
    [17404, 20364],
    [21160, 24360],
    [26624, 29624],
  ]);
  expect(saved.turns[3]?.fragments).toEqual([
    { text: "يوم", startMs: 12280, endMs: 12480 },
    { text: " الخميس.", startMs: 15280, endMs: 15480 },
  ]);
  expect(saved.turns.map((t) => t.id)).toEqual(live?.turns.map((t) => t.id));
  expect(saved.measures).toEqual(source.measures);
  expect(saved.ranges).toEqual(source.ranges);
  expect(saved.partnerSpeech).toEqual(source.partnerSpeech);
  expect(media.mock.calls.flatMap(([, batch]) => batch)).toHaveLength(source.durationMs / 20 + 1);
  expect(save).toHaveBeenLastCalledWith(saved);
});

function shift(turn: Turn | undefined, offset: number) {
  if (!turn) throw new Error("Missing caption");
  for (const span of [turn, ...(turn.fragments ?? [])]) {
    span.startMs += offset;
    span.endMs += offset;
  }
}

it("requires repeated agreement and uses only the measured offset of a matching turn", () => {
  const call = fresh();
  shift(call.turns[1], -320);
  shift(call.turns[3], 420);
  shift(call.turns[5], -140);
  const before = structuredClone(call);
  const aligned = alignTurns(call);
  expect(aligned[1]?.startMs).toBe(3800);
  expect(aligned[5]?.startMs).toBe(21160);
  expect(aligned[3]).toBe(call.turns[3]);
  expect(call).toEqual(before);
  shift(call.turns[5], -550);
  expect(alignTurns(call)).toBe(call.turns);
});

it.each(["complete", "partial", "recovered", "gap", "edited", "decision", "echo"] as const)(
  "keeps an existing or uncertain timeline intact (%s)",
  (why) => {
    const call = fresh();
    if (why === "complete" || why === "partial") call.status = why;
    if (why === "recovered") call.recoveredRanges = call.ranges;
    if (why === "gap")
      call.gaps.push({ track: "partner", startMs: 200, endMs: 1200, reason: "playback" });
    if (why === "edited" && call.turns[1]) call.turns[1].original = "Monday.";
    if (why === "decision") call.decisions.marker = { state: "keep" };
    if (why === "echo") call.playbackMatches = [[4200, 4500]];
    expect(alignTurns(call)).toBe(call.turns);
  },
);

it.each([
  "mute",
  "clipping",
  "quiet",
  "overlap",
  "missing",
  "competing",
  "shared",
  "split",
  "sparse",
  "drift",
  "text",
] as const)("leaves an ambiguous reply at its original position (%s)", (why) => {
  const call = fresh();
  const second = call.turns[3];
  if (!second || !call.partnerSpeech) throw new Error("Missing exchange");
  if (why === "missing")
    call.ranges.you = [
      [0, 12300],
      [12400, 31180],
    ];
  else if (why === "shared") addRange(call.partnerSpeech, 12500, 13400);
  else if (why === "competing")
    call.turns.splice(3, 0, { ...second, id: "extra", startMs: 12200, endMs: 12600 });
  else if (why === "drift") shift(second, -420);
  else if (why === "text") second.text = "السبت.";
  else if (why === "split") call.measures.splice(4, 1);
  else if (why === "sparse") {
    const spikes = Array.from({ length: 9 }, (_, i) => ({
      kind: "speech" as const,
      startMs: 12280 + 440 * i,
      endMs: 12300 + 440 * i,
    }));
    call.measures.splice(3, 3, ...spikes);
  } else call.measures.push({ kind: why, startMs: 12300, endMs: 12400 });
  const aligned = alignTurns(call);
  expect(aligned.find((t) => t.id === second.id)).toBe(second);
  expect(aligned[1]?.startMs).toBe(3800);
});

it("never passes over another speaker or makes a previously separate reply overlap", () => {
  const call = fresh();
  call.turns.splice(1, 0, { id: "aside", speaker: "you", text: "Yes.", startMs: 500, endMs: 600 });
  const aligned = alignTurns(call);
  expect(aligned[0]).toBe(call.turns[0]);
  expect(aligned[2]?.startMs).toBe(3800);
});

it("requires independent conversational turns, even when a lone track appears delayed", () => {
  const call = fresh();
  call.partnerSpeech = [];
  expect(alignTurns(call)).toBe(call.turns);
});

it("does not reuse a microphone delay for already synchronized partner captions", () => {
  const call = fresh();
  for (const index of [0, 2, 4]) shift(call.turns[index], 800);
  const aligned = alignTurns(call);
  for (const index of [0, 2, 4, 6]) expect(aligned[index]).toBe(call.turns[index]);
  expect(aligned[1]?.startMs).toBe(3800);
  expect(alignTurns({ ...call, turns: aligned })).toBe(aligned);
});

it("leaves an autosaved call loaded from history untouched even before recovery sets its status", () => {
  const call = fresh();
  call.recoveredDurationMs = call.durationMs;
  expect(alignTurns(call)).toBe(call.turns);
});
