import { createElement as el } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { appointment } from "../../../tests/fixtures/appointment";
import { conversation } from "../../../tests/fixtures/conversation";
import type { Language } from "../../i18n/languages";
import { AppLanguage } from "../../i18n/useI18n";
import { localMoments } from "../../insights/speech/local";
import type { Call } from "../../records/call";
import { messages } from "../analysis/messages";
import { replay } from "../messages";
import { Guide } from "./Guide";
import { labels } from "./labels";
import { exchange, followUp, highlights, momentAt, notesFor, section } from "./notes";

function opening(call: Call, language: Language = "en") {
  const notes = notesFor(call);
  const props = { call, notes, ...highlights(call, notes), inspect: () => {} };
  return renderToStaticMarkup(el(AppLanguage.Provider, { value: language }, el(Guide, props)));
}

for (const language of ["en", "ar"] as const) {
  const ar = language === "ar";
  const copy = replay[language];
  const report = messages[language];
  it(`pairs a specific strength and neutral speech observation with the speaker's later repair in ${language}`, () => {
    const call = appointment(language, 1);
    const html = opening(call, language);
    expect(html).toContain(copy.search.meaning);
    expect(html).toContain(copy.search.speech);
    expect(html).toContain(call.review?.goal?.reason);
    expect(html).toContain(copy.earlier);
    expect(html).toContain(ar ? "الخميس مع العشرة" : "Thursday at ten");
    expect(html).toContain(ar ? 'lang="ar-TN"' : 'lang="en"');
    expect(html).not.toContain(ar ? "آخر الجمعة" : "the end of the week");
  });
  it(`separates missing evidence from an empty review and paid retries in ${language}`, () => {
    const call = appointment(language, 1);
    const review = call.review;
    const turn = call.turns[1];
    if (!turn || !review) throw new Error("Missing fixture");
    call.review = {
      ...review,
      goal: undefined,
      clarity: undefined,
      relevance: undefined,
      findings: [],
    };
    const empty = opening(call, language);
    expect(empty).toContain(report.unverified);
    expect(empty).not.toContain(copy.search.speech);
    expect(empty).not.toContain(labels[language].success);
    expect(empty).not.toContain(copy.try);
    call.review.state = "pending";
    expect(opening(call, language)).not.toContain(report.unverified);
    call.review.state = "partial";
    turn.text = "";
    const partial = opening(call, language);
    expect(partial).toContain(report.captionGap);
    expect(partial).toContain(report.openCaption);
    expect(partial).not.toContain(report.unverified);
    expect(partial).not.toContain(report.retry);
  });
}

it("does not relabel a pause or an automatic observation as a practice problem", () => {
  const call = conversation();
  Object.assign(call, localMoments(call));
  const notes = notesFor(call);
  const focus = highlights(call, notes);
  expect(focus.practice).toBeUndefined();
  const repeat = focus.listen;
  if (!repeat) throw new Error("Missing audio example");
  call.decisions[repeat.id] = { state: "dismiss" };
  const html = opening(call);
  expect(html).not.toContain("a sound more than once");
  expect(html).not.toContain(replay.en.try);
  expect(html).toContain(replay.en.search.speech);
  expect(momentAt(call, 11400, "delivery").measurements).toBe(true);
});

it("never suggests rehearsing a partner line, silence, or an uncaptioned overlap", () => {
  const call = appointment("en", 1);
  const partner = call.turns[0];
  if (!partner) throw new Error("Missing example");
  call.turns.push({ id: "unknown", speaker: "you", startMs: 700, endMs: 1200, text: "" });
  call.partnerSpeech = [[0, 2400]];
  for (const [turnId, startMs] of [
    [partner.id, 500],
    ["unknown", 800],
    [undefined, 3000],
  ] as const) {
    call.moments = [{ id: "mine", kind: "manual", turnId, startMs, endMs: startMs + 300 }];
    call.decisions.mine = { state: "keep", difficulty: "yes" };
    const notes = notesFor(call);
    expect(notes.find((n) => n.id === "mine")).toBeDefined();
    expect(highlights(call, notes).practice?.kind).toBe("clarity");
    expect(opening(call)).toContain(replay.en.earlier);
  }
});

it("restoring supported feedback cannot duplicate its preserved bookmark", () => {
  const call = conversation();
  const note = notesFor(call)[0];
  if (!note) throw new Error("Missing note");
  call.moments.push({
    id: note.id,
    startMs: note.startMs,
    endMs: note.endMs,
    kind: "manual",
    turnId: note.turnId,
  });
  call.decisions[note.id] = { state: "keep" };
  expect(
    notesFor(call)
      .filter((n) => n.id === note.id)
      .map((n) => n.kind),
  ).toEqual([note.kind]);
});

it("plays through the speaker's own repair and its confirmation only while supported", () => {
  const call = appointment("en", 1);
  const { practice, strength } = highlights(call, notesFor(call));
  const turn = call.turns[3];
  if (!turn || !practice || !strength) throw new Error("Missing example");
  const selected = { span: practice, turn, note: practice };
  expect(exchange(call, selected).endMs).toBeGreaterThanOrEqual(28800);
  call.decisions[strength.id] = { state: "dismiss" };
  expect(exchange(call, selected).endMs).toBeLessThanOrEqual(20300);
  expect(opening(call)).not.toContain(call.review?.goal?.reason);
  expect(opening(call)).not.toContain(replay.en.earlier);
});

it("guide links and repair examples play a full turn while the detail keeps the precise marker", () => {
  const call = appointment("en", 1);
  const notes = notesFor(call);
  const { practice, listen } = highlights(call, notes);
  if (!practice || !listen) throw new Error("Missing guidance");
  expect(section(call, listen)).toMatchObject({
    note: { endMs: 4100 },
    span: { speaker: "you", endMs: 7650 },
  });
  const repair = followUp(call, practice, notes);
  expect(repair?.selection.span).toBe(call.turns[5]);
  expect(repair?.reply).toBe(call.turns[6]);
});
