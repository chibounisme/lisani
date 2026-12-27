import { expect, it } from "vitest";
import { alignTurns } from "./alignment";
import { blankCall, type Range } from "./call";
import { Transcript } from "./transcript";

function splitReply() {
  const call = blankCall({ title: "", scene: { situation: "Scheduling", listener: "Host" } });
  call.durationMs = 36800;
  call.ranges = { you: [[0, 36800]], partner: [[7, 36147]], camera: [] };
  call.partnerSpeech = [
    [1607, 3807],
    [11787, 15487],
    [22027, 27987],
    [33087, 35127],
  ];
  const speech: Range[] = [
    [4620, 10140],
    [16420, 20720],
    [28680, 31700],
  ];
  call.measures = speech.map(([startMs, endMs]) => ({ kind: "speech", startMs, endMs }));
  const transcript = new Transcript();
  const say = (speaker: "you" | "partner", startMs: number, endMs: number, text: string) =>
    transcript.add({ speaker, startMs, endMs, text });
  say("partner", 800, 3000, "Hello!");
  say("you", 5600, 11000, "I want to move my appointment.");
  say("partner", 10800, 14600, "What time on Thursday?");
  say("you", 17400, 21000, "Thursday at ten. The name is Taylor");
  say("partner", 21200, 21400, "All right");
  say("you", 21400, 21600, " Morgan");
  say("partner", 21400, 21600, ",");
  say("you", 21600, 21800, " ");
  say("partner", 21600, 27400, " Taylor Morgan, you’re all set.");
  say("you", 29600, 32400, "Thank you.");
  say("partner", 32200, 34200, "See you then.");
  call.turns = transcript.turns();
  return call;
}

it("keeps a delayed surname with its owner only when both tracks establish the same delays across replies", () => {
  const call = splitReply();
  const raw = structuredClone(call);
  expect(call.turns).toHaveLength(9);
  const turns = alignTurns(call);
  expect(turns).toHaveLength(7);
  expect(turns[3]).toMatchObject({
    id: "t4",
    startMs: 16420,
    endMs: 20720,
    text: "Thursday at ten. The name is Taylor Morgan",
  });
  expect(turns[4]).toMatchObject({
    id: "t5",
    startMs: 22027,
    text: "All right, Taylor Morgan, you’re all set.",
  });
  expect(turns[3]?.fragments?.some((f) => f.text === " Morgan" && f.startMs === 20420)).toBe(true);
  expect(call).toEqual(raw);
});

it.each([
  "interruption",
  "delay",
  "no partner data",
  "prior review",
  "complete answer",
  "loss",
] as const)("keeps the utterances distinct on ambiguous evidence (%s)", (reason) => {
  const call = splitReply();
  if (reason === "interruption")
    call.measures.push({ kind: "speech", startMs: 21400, endMs: 21600 });
  if (reason === "delay")
    call.partnerSpeech = [
      [1607, 3807],
      [11787, 15487],
      [21300, 27400],
      [33087, 35127],
    ];
  if (reason === "no partner data") call.partnerSpeech = [];
  if (reason === "prior review") call.status = "complete";
  if (reason === "loss")
    call.gaps.push({ track: "you", startMs: 21300, endMs: 21500, reason: "missing" });
  if (reason === "complete answer") {
    const turn = call.turns[3];
    const first = turn?.fragments?.[0];
    if (!turn || !first) throw new Error("Missing answer");
    turn.text += ".";
    first.text += ".";
  }
  expect(alignTurns(call).map((t) => t.text)).toEqual(call.turns.map((t) => t.text));
});
