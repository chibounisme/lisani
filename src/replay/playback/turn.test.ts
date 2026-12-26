import { expect, it } from "vitest";
import { blankCall, type Turn } from "../../records/call";
import { exchange } from "../timeline/notes";
import { turnAudio } from "./turn";

function session(...turns: Turn[]) {
  const call = blankCall({
    title: "Directions",
    scene: { situation: "Directions", listener: "Pat" },
  });
  call.durationMs = 20000;
  call.turns = turns;
  return call;
}

const answer: Turn = {
  id: "answer",
  speaker: "you",
  text: "Take the second left.",
  startMs: 9500,
  endMs: 13000,
};
const question: Turn = {
  id: "ask",
  speaker: "partner",
  text: "Which way?",
  startMs: 100,
  endMs: 6000,
};

it("recovers an early start across a brief pause without swallowing the preceding overlap", () => {
  const overlap: Turn = { id: "missing", speaker: "you", text: "", startMs: 400, endMs: 7200 };
  const call = session(question, overlap, answer);
  call.partnerSpeech = [[450, 6900]];
  call.measures = [
    { kind: "speech", startMs: 400, endMs: 7200 },
    { kind: "speech", startMs: 7400, endMs: 9300 },
    { kind: "speech", startMs: 9500, endMs: 13200 },
  ];
  const audio = turnAudio(call, answer);
  expect(audio.startMs).toBeGreaterThanOrEqual(7200);
  expect(audio.startMs).toBeLessThanOrEqual(7400);
  expect(audio.endMs).toBeGreaterThanOrEqual(13200);
  expect(turnAudio(call, overlap).endMs).toBeLessThan(9500);
  expect(exchange(call, { span: answer, turn: answer }).startMs).toBe(0);
});

it("keeps both speakers when captions overlap, even for a long reply split into fragments", () => {
  const line: Turn = {
    ...answer,
    startMs: 5800,
    endMs: 156000,
    fragments: [
      { text: "Take the", startMs: 5800, endMs: 7600 },
      { text: " second left.", startMs: 154800, endMs: 156000 },
    ],
  };
  const call = session(question, line);
  call.durationMs = 158000;
  call.partnerSpeech = [[250, 7300]];
  call.measures = [
    { kind: "speech", startMs: 3800, endMs: 8000 },
    { kind: "speech", startMs: 154200, endMs: 157900 },
  ];
  const audio = turnAudio(call, line);
  expect(audio.startMs).toBeLessThanOrEqual(3800);
  expect(audio.endMs).toBe(158000);
  expect(turnAudio(call, question).endMs).toBeGreaterThanOrEqual(7300);
  expect(line).toMatchObject({ startMs: 5800, endMs: 156000 });
});

it("does not extend past a mute, a missing recording or verified speaker playback", () => {
  const call = session(answer);
  call.measures = [
    { kind: "speech", startMs: 0, endMs: 20000 },
    { kind: "mute", startMs: 6000, endMs: 7000 },
  ];
  call.gaps = [{ track: "you", startMs: 14500, endMs: 16000, reason: "missing" }];
  expect(turnAudio(call, answer)).toEqual({ startMs: 7000, endMs: 14500 });
  call.playbackMatches = [[7000, 8200]];
  expect(turnAudio(call, answer).startMs).toBe(8200);
});

it("includes an uncaptioned continuation but stops before a separate answer", () => {
  const call = session(
    answer,
    { ...answer, id: "unheard", text: "", startMs: 13550, endMs: 15200 },
    { ...answer, id: "later", startMs: 15400, endMs: 16500 },
  );
  call.measures = [
    { kind: "speech", startMs: 9800, endMs: 15200 },
    { kind: "speech", startMs: 15400, endMs: 16600 },
  ];
  const audio = turnAudio(call, answer);
  expect(audio.endMs).toBeGreaterThanOrEqual(15200);
  expect(audio.endMs).toBeLessThanOrEqual(15400);
});

it("keeps a delayed partner reply with the exchange even when the partner has no caption", () => {
  const missing = { ...question, text: "", startMs: 15200, endMs: 16700 };
  const call = session(answer, missing);
  call.partnerSpeech = [[15200, 16700]];
  expect(exchange(call, { span: answer, turn: answer }).endMs).toBeGreaterThanOrEqual(16700);
});

it("uses caption context on the same clock for camera and old sessions with no measurements", () => {
  const call = session(question, answer);
  call.video = true;
  call.ranges.camera = [[0, 12000]];
  expect(turnAudio(call, answer)).toEqual({ startMs: 8700, endMs: 13800 });
  expect(turnAudio(call, question)).toEqual({ startMs: 0, endMs: 6800 });
});

it("does not cut a new sound at the preceding caption's estimated endpoint", () => {
  const prior = { ...answer, id: "prior", startMs: 5000, endMs: 8900 };
  const call = session(prior, answer);
  call.measures = [
    { kind: "speech", startMs: 5200, endMs: 8400 },
    { kind: "speech", startMs: 8650, endMs: 12900 },
  ];
  const audio = turnAudio(call, answer);
  expect(audio.startMs).toBeGreaterThanOrEqual(8400);
  expect(audio.startMs).toBeLessThanOrEqual(8650);
});

it("follows a delayed playout when no sound reached the partner caption's window", () => {
  const call = session(question, answer);
  call.partnerSpeech = [[7100, 8400]];
  expect(turnAudio(call, question).endMs).toBeGreaterThanOrEqual(8400);
  const next = { ...question, id: "different", startMs: 7000, endMs: 8500 };
  call.turns.splice(1, 0, next);
  expect(turnAudio(call, question).endMs).toBeLessThanOrEqual(7000);
});
