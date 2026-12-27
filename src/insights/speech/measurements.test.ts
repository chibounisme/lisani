import { createElement as element } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { conversation } from "../../../tests/fixtures/conversation";
import { paceSample } from "../../../tests/fixtures/paceSample";
import { formats } from "../../i18n/format";
import { messages } from "../../i18n/messages";
import { AppLanguage } from "../../i18n/useI18n";
import { astra, type Call, type Measured } from "../../records/call";
import { recover } from "../../records/recovery";
import { Evidence } from "../../replay/detail/Evidence";
import { detail } from "../../replay/detail/messages";
import { supported } from "../review/evidence";
import { localMoments } from "./local";
import { readings, replyMeasurements } from "./measurements";

function sample(
  startMs: number,
  endMs: number,
  signal: Measured["delivery"]["signal"] = "usable",
): Measured {
  const spanMs = signal === "usable" ? endMs - startMs : 0;
  return {
    startMs,
    endMs,
    turnId: "first",
    delivery: {
      signal,
      speechMs: spanMs,
      spanMs,
      gaps: [],
      pitchChange: null,
      ending: null,
    },
  };
}

function checkRepeat(call: Call, expected: boolean) {
  const review = call.review;
  if (!review) throw new Error("Missing review");
  const local = localMoments(call).moments;
  const checked = supported(call, review, astra, 0, call.durationMs);
  const saved = recover(call).review;
  for (const items of [local, checked.findings, saved?.findings])
    expect(items?.some((item) => item.kind === "repeat")).toBe(expected);
}

it.each(["partner", "outside", "duplicate"])(
  "ignores a %s sample when checking local cues and reviewed sounds",
  (reason) => {
    const call = conversation();
    const invalid = sample(1000, 7000, "noSpeech");
    if (reason === "partner") invalid.turnId = "choice";
    if (reason === "outside") invalid.startMs = 900;
    if (reason !== "duplicate") call.measured = [];
    call.measured.push(invalid);
    const before = structuredClone(call.measured);
    checkRepeat(call, true);
    expect(call.measured).toEqual(before);
  },
);

it("ignores an impossible pause but honors a measured pause over the same word", () => {
  const call = conversation();
  const reply = sample(1000, 7000);
  reply.delivery.gaps = [{ startMs: 100, endMs: 900 }];
  call.measured = [reply];
  const finding = () => recover(call).review?.findings.some((f) => f.kind === "repeat");
  expect(finding()).toBe(true);
  reply.delivery.speechMs -= 800;
  expect(finding()).toBe(false);
});

it("keeps saved signal markers and absolute pauses until a valid reading replaces them", () => {
  const call = conversation();
  call.status = "partial";
  const pause = { kind: "pause" as const, startMs: 1100, endMs: 1700 };
  const clipping = { kind: "clipping" as const, startMs: 2600, endMs: 2800 };
  call.measures.push(pause);
  call.moments = [{ ...clipping, id: "clipping-2600-2800" }];
  const reply = sample(1000, 7000);
  call.measured = [{ ...reply, turnId: "choice" }];
  expect(localMoments(call).measures).toEqual(expect.arrayContaining([pause, clipping]));
  call.measured = [reply];
  const { measures } = localMoments(call);
  expect(measures).not.toContainEqual(pause);
  expect(measures).not.toContainEqual(clipping);
});

it("disqualifies a pace comparison only for an applicable sample", () => {
  const call = conversation();
  const fragments = paceSample(false, 10);
  const text = fragments
    .map((f) => f.text)
    .join("")
    .trim();
  const span = { startMs: 0, endMs: 20_000 };
  call.turns = [{ ...span, id: "first", speaker: "you", text, fragments }];
  call.durationMs = span.endMs;
  call.ranges.you = [[0, span.endMs]];
  call.measures = [{ ...span, kind: "speech" }];
  const blocked = sample(500, 1500, "noSpeech");
  const pace = () => localMoments(call).moments.filter((m) => m.kind === "pace");
  call.measured = [{ ...blocked, turnId: "missing" }];
  expect(pace()).toMatchObject([{ startMs: 10_000, endMs: 20_000 }]);
  call.measured = [blocked];
  expect(pace()).toEqual([]);
});

it.each(["quiet", "noSpeech", "interrupted", "clipping"] as const)(
  "uses a genuine %s sample as an exclusion, never as a speech total",
  (signal) => {
    const call = conversation();
    call.measured = [sample(1000, 7000, signal)];
    checkRepeat(call, false);
    expect(readings(call)).toEqual([]);
  },
);

it.each(["en", "ar"] as const)(
  "identifies just the measured parts of a reply and merges adjacent samples in %s",
  (language) => {
    const call = conversation();
    const turn = call.turns[1];
    if (!turn) throw new Error("Missing first reply");
    turn.text = "I have a meeting on Wednesday after work.";
    const last = sample(5001, 7000);
    call.measured = [last, sample(1000, 3000), sample(3000, 5000)];
    const render = () =>
      renderToStaticMarkup(
        element(
          AppLanguage.Provider,
          { value: language },
          element(Evidence, { call, turn, play: () => {} }),
        ),
      );
    const copy = detail[language];
    const timing = messages[language].timing;
    const format = formats[language];
    const partial = replyMeasurements(call, turn, readings(call));
    expect(partial).toMatchObject({
      complete: false,
      duration: 5999,
      pace: undefined,
      ranges: [
        [1000, 5000],
        [5001, 7000],
      ],
    });
    const html = render();
    expect(html).toContain(copy.partialSpeech(timing.seconds(5999)));
    expect(html).not.toContain(copy.speech(timing.seconds(5999)));
    expect(html.match(/<button/g)).toHaveLength(2);
    for (const [a, b] of partial.ranges)
      expect(html).toContain(copy.measuredRange(format.precise(a), format.precise(b)));
    call.measured[0] = sample(5000, 7000);
    expect(replyMeasurements(call, turn)).toMatchObject({
      complete: true,
      duration: 6000,
      pace: 80,
      ranges: [[1000, 7000]],
    });
    const full = render();
    expect(full).toContain(copy.speech(timing.seconds(6000)));
    expect(full).not.toContain("<button");
  },
);
