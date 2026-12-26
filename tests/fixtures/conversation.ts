import type { Span } from "../../src/desktop";
import { astra, blankCall, type Call, type Measured } from "../../src/records/call";

function reply(turnId: string, startMs: number, gaps: Span[]): Measured {
  return {
    startMs,
    endMs: startMs + 6000,
    turnId,
    delivery: {
      signal: "usable",
      speechMs: 4200,
      spanMs: 5200,
      gaps,
      pitchChange: null,
      ending: null,
    },
  };
}
export function conversation(): Call {
  const task = { turnId: "second", rating: "yes" as const, reason: "You settled on Friday." };
  return {
    ...blankCall({
      title: "Coffee",
      scene: { situation: "Find a time for coffee.", listener: "A friend" },
    }),
    durationMs: 17000,
    status: "complete",
    language: "English",
    ranges: { you: [[0, 17000]], partner: [[0, 17000]], camera: [] },
    measures: [
      { kind: "speech", startMs: 1100, endMs: 6600 },
      { kind: "speech", startMs: 9100, endMs: 14600 },
    ],
    measured: [reply("first", 1000, []), reply("second", 9000, [{ startMs: 2400, endMs: 3200 }])],
    turns: [
      { speaker: "partner", id: "initial", text: "How about Wednesday?", startMs: 0, endMs: 950 },
      {
        speaker: "you",
        id: "first",
        text: "I I have a meeting on Wednesday.",
        startMs: 1000,
        endMs: 7000,
      },
      { speaker: "partner", id: "choice", text: "Would Friday work?", startMs: 7250, endMs: 8400 },
      {
        speaker: "you",
        id: "second",
        text: "Friday morning would be good for me.",
        startMs: 9000,
        endMs: 15000,
      },
      { speaker: "partner", id: "agreed", text: "Friday it is.", startMs: 15300, endMs: 17000 },
    ],
    reflection: "Only on my device",
    review: {
      model: astra,
      language: "en",
      state: "complete",
      version: 1,
      checked: [[0, 17000]],
      missing: [],
      videoFrames: [],
      audioRanges: [[0, 17000]],
      findings: [
        {
          kind: "repeat",
          startMs: 1120,
          endMs: 1700,
          turnId: "first",
          evidenceId: "",
          quote: "I I",
          explanation: "",
          suggestion: "",
        },
        {
          kind: "success",
          startMs: 9000,
          endMs: 11000,
          turnId: "second",
          evidenceId: "agreed",
          quote: "Friday morning",
          explanation: "You proposed a time.",
          suggestion: "",
        },
      ],
      goal: task,
      clarity: task,
    },
  };
}
