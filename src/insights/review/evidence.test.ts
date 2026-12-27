import { expect, it } from "vitest";
import { astra, blankCall, type Call, type Finding, luna, type Reviewer } from "../../records/call";
import { supported, verdict } from "./evidence";

function call(): Call {
  return {
    ...blankCall({ title: "", scene: { situation: "Book a day", listener: "Receptionist" } }),
    durationMs: 3000,
    video: true,
    reviewVideo: true,
    ranges: { you: [[0, 1500]], partner: [[1500, 3000]], camera: [[200, 1100]] },
    measures: [{ kind: "speech", startMs: 200, endMs: 810 }],
    turns: [
      { id: "you", speaker: "you", text: "I don’t want to cancel.", startMs: 120, endMs: 1200 },
      { id: "reply", speaker: "partner", text: "Okay, let's keep it.", startMs: 1510, endMs: 2200 },
    ],
  };
}
const event: Finding = {
  kind: "movement",
  turnId: "you",
  movement: "lip_contact",
  quote: "I don’t",
  evidenceId: "",
  startMs: 210,
  endMs: 820,
  explanation: "This is unverified.",
  suggestion: "",
};
function check(c: Call, f: Finding = event, frames = [300, 400, 500], model: Reviewer = astra) {
  return supported(
    c,
    { findings: [f, f], videoFrames: frames, audioRanges: [[0, 850]] },
    model,
    0,
    3000,
  );
}

it("keeps a single structured movement observation with three distinct speech-aligned frames", () => {
  const c = call();
  const { findings, frames } = check(c, event, [500, 400, 300, 400, 1600]);
  expect(frames).toEqual([300, 400, 500]);
  expect(findings).toEqual([{ ...event, explanation: "" }]);
  for (const times of [[300, 300, 400], [300, 400, 806], [300, 400, 815], [80, 350, 500], []]) {
    expect(check(c, event, times).findings).toEqual([]);
  }
  expect(check(c, { ...event, movement: "none" }).findings).toEqual([]);
  expect(check({ ...c, reviewVideo: false })).toEqual({ frames: [], findings: [] });
  expect(check(c, event, undefined, luna)).toEqual({ frames: [], findings: [] });
});

it("rejects a camera sequence across an audio pause or a missing camera frame", () => {
  const c = call();
  c.moments = [{ kind: "pause", id: "m", startMs: 350, endMs: 380 }];
  expect(check(c).findings).toEqual([]);
  expect(check(c, event, [300, 420, 500, 700]).findings).toHaveLength(1);
  c.moments = [];
  c.gaps = [{ track: "camera", startMs: 320, endMs: 350, reason: "missing" }];
  expect(check(c).findings).toEqual([]);
});

it("never calls a pause or the partner's voice a difficult start", () => {
  const onset: Finding = { ...event, kind: "start", movement: "none" };
  const c = call();
  expect(check(c, onset).findings).toHaveLength(1);
  c.measures = [{ kind: "speech", startMs: 300, endMs: 500 }];
  c.moments = [{ kind: "pause", startMs: 250, endMs: 655, id: "p" }];
  expect(check(c, onset).findings).toEqual([]);
  c.moments = [];
  for (const kind of ["clipping", "mute", "gap", "overlap"] as const) {
    const mask = { kind, startMs: 300, endMs: 302 };
    expect(check({ ...c, measures: [...c.measures, mask] }, onset).findings).toEqual([]);
  }
  expect(check(c, { ...onset, endMs: 900 }).findings).toEqual([]);
  expect(check(c, { ...onset, turnId: "reply" }).findings).toEqual([]);
  expect(check(c, { ...onset, startMs: 230.5 }).findings).toEqual([]);
  expect(check(c, { ...onset, evidenceId: "reply" }).findings).toEqual([]);
  expect(check(c, onset, undefined, luna).findings).toEqual([]);
});

it("ties exchange feedback to an exact statement and the actual next reply", () => {
  const c = call();
  const evidenceQuote = "Could you clarify what you want to keep?";
  if (c.turns[1]) c.turns[1].text = evidenceQuote;
  const text: Finding = {
    ...event,
    kind: "clarity",
    strategy: "check",
    movement: "none",
    quote: "I don’t want to cancel",
    evidenceId: "reply",
    evidenceQuote,
    explanation: evidenceQuote,
  };
  expect(check(c, text, undefined, luna).findings).toEqual([text]);
  for (const change of [
    { quote: "want to cancel" },
    { evidenceId: "" },
    { turnId: "reply" },
    { evidenceId: "different" },
  ]) {
    expect(check(c, { ...text, ...change }).findings).toEqual([]);
  }
  c.turns.splice(1, 0, {
    id: "another",
    speaker: "you",
    startMs: 1250,
    endMs: 1300,
    text: "Wait.",
  });
  expect(check(c, text).findings).toEqual([]);
});

it("requires a real user quote for conclusions in Stats", () => {
  const c = call();
  const rating = {
    turnId: "you",
    quote: "I don’t want to cancel",
    reason: "You kept the appointment.",
    rating: "yes",
  } as const;
  expect(verdict(c, rating, "goal", 2)).toEqual(rating);
  expect(verdict(c, { ...rating, turnId: "reply" }, "goal", 2)).toBeUndefined();
  expect(verdict(c, { ...rating, rating: "insufficient" }, "goal", 2)).toBeUndefined();
  expect(verdict(c, { ...rating, reason: "  " }, "goal", 2)).toBeUndefined();
  expect(verdict(c, { ...rating, quote: "want to cancel" }, "goal", 2)).toBeUndefined();
});

it("uses the quoted words' actual fragments and rejects an unrelated acoustic claim", () => {
  const c = call();
  const you = c.turns[0];
  if (!you) throw new Error("Missing reply");
  you.text = "الشهر القادم، يوم الخميس";
  you.fragments = [
    { startMs: 150, endMs: 300, text: " الشهر القادم، " },
    { startMs: 980, endMs: 1190, text: "يوم الخميس" },
  ];
  const detail = {
    ...event,
    kind: "success" as const,
    movement: "none" as const,
    quote: "يوم الخميس",
    startMs: 210,
    endMs: 320,
    explanation: "حدّدت اليوم.",
  };
  expect(check(c, detail).findings).toMatchObject([{ startMs: 980, endMs: 1190 }]);
  expect(check(c, { ...detail, kind: "repeat" }).findings).toEqual([]);
  const result = { findings: [detail], videoFrames: [] };
  expect(supported(c, result, luna, 0, 900).findings).toEqual([]);
  expect(supported(c, result, luna, 0, 1050).findings).toEqual([detail]);
  expect(supported(c, result, luna, 0, 3000, 2).findings).toEqual([detail]);
  expect(supported(c, result, luna, 0, 3000, 9).findings).toEqual([]);
  you.original = "Old words";
  expect(check(c, detail).findings).toEqual([detail]);
});
