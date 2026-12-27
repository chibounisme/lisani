import { createElement as element } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { conversation } from "../../../tests/fixtures/conversation";
import { formats } from "../../i18n/format";
import { messages } from "../../i18n/messages";
import { AppLanguage } from "../../i18n/useI18n";
import { localMoments } from "../../insights/speech/local";
import { readRecord } from "../../records/decode/record";
import { recover } from "../../records/recovery";
import { notesFor } from "../timeline/notes";
import { Evidence } from "./Evidence";
import { detail } from "./messages";

it("never plays a pitch or volume cue outside the measured reply", () => {
  const call = conversation();
  const turn = call.turns[1];
  const sample = call.measured[0];
  if (!turn || !sample) throw new Error("Missing reply");
  sample.delivery.pitchChange = { startMs: 6200, endMs: 6800, semitones: 3 };
  sample.delivery.ending = { startMs: 5800, endMs: 6400, differenceDb: 6 };
  const html = renderToStaticMarkup(element(Evidence, { call, turn, play: () => {} }));
  expect(html).toContain(detail.en.speech(messages.en.timing.seconds(4200)));
  expect(html).not.toContain("The pace estimate");
  expect(html).not.toContain("<button");
});

it.each(["en", "ar"] as const)(
  "keeps caption-only masks out of overlap feedback in %s",
  (language) => {
    const saved = conversation();
    const opening = saved.turns[0];
    if (!opening) throw new Error("Missing opening");
    opening.endMs = 1050;
    Object.assign(saved, localMoments(saved));
    expect(saved.measures).toContainEqual({ kind: "overlap", startMs: 1000, endMs: 1050 });

    const call = recover(readRecord(saved, saved.id).call);
    expect(notesFor(call).some((note) => note.kind === "overlap")).toBe(false);
    const turn = call.turns[1];
    if (!turn) throw new Error("Missing reply");
    const html = renderToStaticMarkup(
      element(
        AppLanguage.Provider,
        { value: language },
        element(Evidence, { call, turn, play: () => {} }),
      ),
    );
    expect(html).toContain(detail[language].signal);
    expect(html).not.toContain(detail[language].overlap);
  },
);

it.each(["en", "ar"] as const)(
  "shows one pace and one true reply ending across chunks in %s",
  (language) => {
    const call = conversation();
    const turn = call.turns[1];
    if (!turn) throw new Error("Missing reply");
    const line =
      language === "ar"
        ? "يمكنني العودة إلى المنزل اليوم بعد انتهاء الاجتماع."
        : "I can return when the meeting ends today.";
    call.language = language === "ar" ? "Arabic" : "English";
    call.turns = [turn];
    turn.text = `${line} `.repeat(25).trim();
    turn.endMs = call.durationMs = 151000;
    call.ranges.you = [[1000, 151000]];
    call.measured = [
      { startMs: 1000, endMs: 121000, differenceDb: 3 },
      { startMs: 121000, endMs: 151000, differenceDb: -4 },
    ].map(({ startMs, endMs, differenceDb }) => ({
      startMs,
      endMs,
      turnId: turn.id,
      delivery: {
        signal: "usable",
        spanMs: endMs - startMs,
        speechMs: endMs - startMs - 600,
        gaps: [{ startMs: 2200, endMs: 2800 }],
        pitchChange: null,
        ending: { startMs: endMs - startMs - 600, endMs: endMs - startMs, differenceDb },
      },
    }));
    const html = renderToStaticMarkup(
      element(
        AppLanguage.Provider,
        { value: language },
        element(Evidence, { call, turn, play: () => {} }),
      ),
    );
    const copy = detail[language];
    expect(html).toContain(copy.pace("80"));
    expect(html).toContain(copy.timingDetail);
    expect(html).toContain(copy.speech(messages[language].timing.seconds(148800)));
    expect(html).toContain("0:03.2");
    expect(html).toContain("2:03.2");
    expect(html).not.toContain(copy.ending(formats[language].decimal(3)));
    expect(html).toContain(copy.ending(formats[language].decimal(-4)));
  },
);
