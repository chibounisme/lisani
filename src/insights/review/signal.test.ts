import { expect, it } from "vitest";
import { astra, blankCall, type Call, type Finding } from "../../records/call";
import { recover } from "../../records/recovery";
import { supported } from "./evidence";

const sound: Finding = {
  kind: "restart",
  turnId: "line",
  quote: "Thursday",
  startMs: 200,
  endMs: 800,
  evidenceId: "",
  explanation: "",
  suggestion: "",
};
const movement: Finding = { ...sound, kind: "movement", movement: "jaw" };

function check(changes: Partial<Call>, expected: Finding[]) {
  const review = {
    model: astra,
    language: "en",
    version: 1,
    state: "complete",
    checked: [[0, 1500]],
    missing: [],
    video: true,
    audioRanges: [[0, 1000]],
    videoFrames: [250, 450, 650],
    findings: [sound, movement],
  } satisfies NonNullable<Call["review"]>;
  const call: Call = {
    ...blankCall({ title: "", scene: { situation: "Meet", listener: "Pat" } }),
    status: "complete",
    durationMs: 1500,
    video: true,
    reviewVideo: true,
    turns: [
      { speaker: "you", id: "line", text: "Thursday", startMs: 100, endMs: 900 },
      { speaker: "partner", id: "next", text: "Thanks", startMs: 1000, endMs: 1400 },
    ],
    ranges: { you: [[0, 1000]], camera: [[0, 1000]], partner: [[1000, 1500]] },
    measures: [{ kind: "speech", startMs: 100, endMs: 900 }],
    review,
    ...changes,
  };
  expect(supported(call, review, astra, 0, call.durationMs).findings).toEqual(expected);
  expect(recover(call).review?.findings).toEqual(expected);
}

it("excludes microphone playback matches and keeps both sides of the boundary", () => {
  check({ playbackMatches: [[799, 820]] }, []);
  check(
    {
      playbackMatches: [
        [50, 200],
        [800, 950],
      ],
    },
    [sound, movement],
  );
});

it("keeps microphone evidence when a camera interruption rules out movement", () => {
  check(
    {
      measures: [
        { kind: "speech", startMs: 100, endMs: 900 },
        { kind: "cameraOff", startMs: 300, endMs: 350 },
      ],
    },
    [sound],
  );
});

it("excludes partner speech even when the overlap marker is missing", () => {
  check({ partnerSpeech: [[300, 400]] }, []);
  check({ gaps: [{ track: "partner", startMs: 300, endMs: 400, reason: "missing" }] }, []);
  check({ partnerSpeech: [[800, 1200]] }, [sound, movement]);
});

it("does not mistake a relative decrease in volume for an unusable sample", () => {
  check(
    {
      measures: [
        { kind: "speech", startMs: 100, endMs: 900 },
        { kind: "quiet", startMs: 100, endMs: 900 },
      ],
    },
    [sound, movement],
  );
});

it.each(["clipping", "quiet", "noSpeech", "interrupted"] as const)(
  "does not infer a speech event from a sample measured as %s",
  (signal) => {
    check(
      {
        measured: [
          {
            turnId: "line",
            startMs: 100,
            endMs: 900,
            delivery: {
              signal,
              speechMs: signal === "noSpeech" ? 0 : 500,
              spanMs: 700,
              gaps: [],
              pitchChange: null,
              ending: null,
            },
          },
        ],
      },
      [],
    );
  },
);

it("combines relative delivery gaps with absolute pauses without hiding a real restart", () => {
  const measured: Call["measured"] = [
    {
      turnId: "line",
      startMs: 200,
      endMs: 900,
      delivery: {
        signal: "usable",
        speechMs: 300,
        spanMs: 700,
        gaps: [{ startMs: 200, endMs: 600 }],
        pitchChange: null,
        ending: null,
      },
    },
  ];
  check({ measured }, [sound]);
  check(
    {
      measured,
      measures: [
        { kind: "speech", startMs: 100, endMs: 900 },
        { kind: "pause", startMs: 150, endMs: 400 },
      ],
    },
    [],
  );
});

it("rejects a meter tail or duplicated speech spans covering too little of the event", () => {
  for (const duration of [1, 19, 20, 199]) {
    const speech = { kind: "speech" as const, startMs: 800 - duration, endMs: 900 };
    check({ measures: [speech, speech, speech] }, []);
  }
  check({ measures: [{ kind: "speech", startMs: 600, endMs: 900 }] }, [sound]);
  check(
    {
      measures: [
        { kind: "speech", startMs: 100, endMs: 900 },
        { kind: "pause", startMs: 300, endMs: 701 },
      ],
    },
    [],
  );
});

it("does not count the sub-frame tail next to a pause toward the speech threshold", () => {
  for (const tail of [19, 20]) {
    check(
      {
        measures: [
          { kind: "speech", startMs: 100, endMs: 900 },
          { kind: "pause", startMs: 200 + tail, endMs: 600 + tail },
        ],
      },
      tail === 20 ? [sound] : [],
    );
  }
});

it("treats adjoining and overlapping pauses as one silent interval", () => {
  for (const endMs of [400, 500]) {
    check(
      {
        measures: [
          { kind: "speech", startMs: 150, endMs: 900 },
          { kind: "pause", startMs: 400, endMs: 850 },
          { kind: "pause", startMs: 100, endMs },
        ],
      },
      [],
    );
  }
});
