import { expect, it } from "vitest";
import { astra, blankCall, type Call, type Finding, type Take } from "./call";
import { recover } from "./recovery";
import { outline } from "./summary";

function saved(): Call {
  const finding: Finding = {
    kind: "repeat",
    startMs: 120,
    endMs: 370,
    turnId: "reply",
    quote: "غدوة",
    suggestion: "",
    explanation: "",
    evidenceId: "",
  };
  const goal = { turnId: "reply", rating: "yes" as const, reason: "حددت اليوم." };
  return {
    ...blankCall({ title: "", scene: { listener: "Receptionist", situation: "Book" } }),
    status: "complete",
    durationMs: 1000,
    language: "Tunisian Arabic",
    speechMs: 400,
    turns: [
      { id: "reply", speaker: "you", startMs: 100, endMs: 500, text: "غدوة مع العشرة" },
      { id: "confirm", speaker: "partner", startMs: 500, endMs: 900, text: "حاضر" },
    ],
    measures: [{ kind: "speech", startMs: 100, endMs: 500 }],
    video: true,
    reviewVideo: true,
    ranges: { you: [[0, 800]], partner: [[500, 1000]], camera: [[120, 361]] },
    recoveredRanges: { you: [[0, 800]], partner: [[500, 1000]] },
    recoveredCameraMs: [120, 200, 280, 360],
    review: {
      state: "complete",
      version: 1,
      checked: [[0, 1000]],
      missing: [],
      model: astra,
      language: "ar",
      goal,
      video: true,
      videoFrames: [120, 200, 280, 360],
      audioRanges: [[0, 800]],
      findings: [
        finding,
        { ...finding, kind: "movement", movement: "jaw", endMs: 330 },
        { ...finding, kind: "success", evidenceId: "confirm", explanation: "أكّد الموعد." },
      ],
    },
  };
}

it("preserves valid local audio and exact frame evidence on recovery", () => {
  const record = saved();
  const call = recover(record);
  expect(call.review?.findings.map((f) => f.kind)).toEqual(["repeat", "movement", "success"]);
  expect(call.review?.goal?.rating).toBe("yes");
  expect(call.review?.videoFrames).toEqual([120, 200, 280, 360]);
  expect(call.recoveredRanges).toBeUndefined();
  expect(call.recoveredCameraMs).toBeUndefined();
  expect(record.recoveredCameraMs).toHaveLength(4);
});

it("an interpolated frame is never a substitute for the missing camera evidence", () => {
  const record = saved();
  record.recoveredCameraMs = [120, 201, 280, 360];
  const call = recover(record);
  expect(call.review?.videoFrames).toEqual([120, 280, 360]);
  expect(call.review?.findings.map((f) => f.kind)).toEqual(["repeat", "success"]);
  expect(call.review?.goal?.rating).toBe("yes");
});

it("losing audio identifies the exact hole and withholds dependent conclusions", () => {
  const record = saved();
  record.recoveredRanges = {
    you: [
      [0, 150],
      [225, 800],
    ],
    partner: [[500, 1000]],
  };
  const call = recover(record);
  expect(call.gaps).toEqual([{ track: "you", startMs: 150, endMs: 225, reason: "missing" }]);
  expect(call.status).toBe("partial");
  expect(call.review?.state).toBe("partial");
  expect(call.review?.goal).toBeUndefined();
  expect(outline(call).goalAt).toBeUndefined();
  expect(call.review?.findings.map((f) => f.kind)).toEqual(["success"]);
  expect(recover({ ...call, recoveredRanges: record.recoveredRanges }).gaps).toEqual(call.gaps);
});

it("a damaged or stale quotation cannot reappear as a finding", () => {
  const record = saved();
  if (record.turns[0]) record.turns[0].text = "غدوة؟ لا، اليوم";
  const call = recover(record);
  expect(call.review?.findings.length).toBe(3);
  if (record.turns[0]) record.turns[0].text = "اليوم";
  expect(recover(record).review?.findings).toEqual([]);
});

it("a pending result cannot become a finished review after a crash", () => {
  const record = saved();
  if (record.review) record.review.state = "pending";
  const call = recover(record);
  expect(call.status).toBe("complete");
  expect(call.review?.state).toBe("partial");
  expect(call.review?.goal).toBeUndefined();
  expect(outline(call).goal).toBeUndefined();
});

it("untranscribed live speech is retained on both sides and actual duration follows media", () => {
  const record = saved();
  record.status = "live";
  record.recoveredDurationMs = 2500;
  record.partnerSpeech = [[1000, 2400]];
  record.turns = [];
  record.review = undefined;
  record.recoveredRanges = { you: [[0, 800]], partner: [[500, 2500]] };
  const call = recover(record);
  expect(call.durationMs).toBe(2500);
  expect(call.status).toBe("partial");
  expect(call.turns.map((t) => [t.speaker, t.text, t.startMs, t.endMs])).toEqual([
    ["you", "", 100, 500],
    ["partner", "", 1000, 2400],
  ]);
});

it("a reserved retry survives only if every sample was committed", () => {
  const record = saved();
  const take = (track: Take["track"]): Take => ({
    track,
    createdMs: 1,
    startMs: 100,
    endMs: 500,
    durationMs: 2000,
  });
  record.takes = [
    take("retry-empty"),
    take("retry-partial"),
    take("retry-trimmed"),
    take("retry-ok"),
  ];
  record.trimmedTracks = ["retry-trimmed"];
  record.recoveredRanges = {
    you: [[0, 800]],
    partner: [[500, 1000]],
    "retry-partial": [
      [0, 700],
      [702, 2000],
    ],
    "retry-ok": [[0, 2000]],
    "retry-trimmed": [[0, 2000]],
  };
  const call = recover(record);
  expect(call.takes).toEqual([take("retry-ok")]);
  expect(call.durationMs).toBe(1000);
  expect(call.status).toBe("complete");
});

it("trimming camera erases only its evidence and associated decisions", () => {
  const record = saved();
  record.trimmedTracks = ["camera"];
  record.decisions = {
    "reply-movement-120-330": { state: "keep" },
    "reply-repeat-120-370": { state: "keep" },
  };
  const call = recover(record);
  expect(call).toMatchObject({ video: false, reviewVideo: false, ranges: { camera: [] } });
  expect(call.review).toMatchObject({ video: false, videoFrames: [] });
  expect(call.review?.findings.map((f) => f.kind)).toEqual(["repeat", "success"]);
  expect(call.decisions).toEqual({ "reply-repeat-120-370": { state: "keep" } });
});
