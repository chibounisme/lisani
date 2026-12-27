import { createElement as element, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { conversation } from "../../tests/fixtures/conversation";
import { AppLanguage } from "../i18n/useI18n";
import { Feedback } from "./detail/Feedback";
import { detail } from "./detail/messages";
import { replay } from "./messages";
import { messages as playback } from "./playback/messages";
import { messages as retry } from "./retry/messages";
import { AudioClips } from "./timeline/AudioClips";
import { FindMoment } from "./timeline/FindMoment";
import { byTurn, notesFor } from "./timeline/notes";
import { timelineRows } from "./timeline/rows";

const noop = () => {};

it.each(["en", "ar"] as const)("labels grouped clips and overlap decisions in %s", (language) => {
  const render = (child: ReactNode) =>
    renderToStaticMarkup(element(AppLanguage.Provider, { value: language }, child));
  const copy = replay[language];
  const call = conversation();
  call.review = undefined;
  call.partnerSpeech = [[0, 3000]];
  call.turns = [540, 980, 1420].map((startMs) => ({
    id: `missing-${startMs}`,
    startMs,
    endMs: startMs + 310,
    speaker: "you",
    text: "",
  }));
  const note = {
    id: "overlap-1420-1730",
    kind: "overlap" as const,
    turnId: "missing-1420",
    startMs: 1420,
    endMs: 1730,
  };
  call.moments = [note];
  const feedback = () => render(element(Feedback, { call, note }));
  expect(feedback()).toContain(copy.keep);
  expect(feedback()).toContain(copy.dismiss);
  call.decisions[note.id] = { state: "keep" };
  expect(feedback()).toContain(copy.kept);
  const notes = notesFor(call);
  const [group] = timelineRows(call, byTurn(call, notes));
  if (!group || !("clips" in group)) throw new Error("Missing clip group");
  const clips = render(element(AudioClips, { clips: group.clips, inspect: noop }));
  expect(clips).toContain(copy.uncaptioned);
  expect(clips).toContain(`aria-label="${copy.inspect("0:00.98")}"`);
  const search = render(element(FindMoment, { call, notes, close: noop, choose: noop }));
  expect(search).toContain(copy.search.kept);
  expect(search).toContain(copy.search.hidden);
  expect(search).toContain(copy.uncaptioned);
  expect(search).not.toContain(copy.missing);
  call.decisions[note.id] = { state: "dismiss" };
  expect(feedback()).toContain(copy.hidden);
  expect(feedback()).toContain(copy.restore);
  expect(feedback()).not.toContain(detail[language].question);
});

it("keeps transcript syntax literal and isolates signed measurements in Arabic", () => {
  const text = "{word} <name> #";
  expect(replay.ar.quote(text)).toBe(`“${text}”`);
  expect(retry.en.pauseAfter(text)).toBe(`Pause after \u2068${text}\u2069`);
  expect(detail.ar.ending("-2.4")).toContain("\u2066-2.4\u00a0dB\u2069");
  expect(detail.ar.pitch("-1.2")).toContain("\u2068-1.2\u2069");
  expect(playback.ar.privateTake("")).toBe("محاولة خاصة");
  expect(playback.ar.privateTake("12")).toBe("المحاولة الخاصة 12");
});

it("isolates precise timestamps and mixed-language pause labels", () => {
  expect(replay.ar.inspect("0:42.3")).toContain("\u20660:42.3\u2069");
  expect(replay.ar.playLine("0:42")).toContain("\u20660:42\u2069");
  expect(retry.ar.pauseAfter("ten.")).toBe("توقّف بعد \u2068ten.\u2069");
  expect(retry.en.pauseAfter("موعد،")).toBe("Pause after \u2068موعد،\u2069");
});
