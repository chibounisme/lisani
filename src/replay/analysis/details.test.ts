import { createElement as element } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { conversation } from "../../../tests/fixtures/conversation";
import { readPartner } from "../../conversation/partners";
import type { Language } from "../../i18n/languages";
import { AppLanguage } from "../../i18n/useI18n";
import type { Preferences } from "../../preferences";
import { astra, type Call, luna } from "../../records/call";
import { Details } from "./Details";
import { messages } from "./messages";

vi.mock("../../openai/Access", () => ({
  useProviderAccess: () => ({ status: { state: "ready", revision: 1 } }),
}));

const noop = () => {};
function render(call: Call, language: Language = "en") {
  const settings: Preferences = {
    appLanguage: language,
    theme: "system",
    device: null,
    partner: readPartner({ provider: "openai" }),
    reviewer: astra,
    reviewVideo: false,
    informed: true,
    liveCue: false,
  };
  return renderToStaticMarkup(
    element(
      AppLanguage.Provider,
      { value: language },
      element(Details, {
        call,
        settings,
        close: noop,
        back: noop,
        inspect: noop,
        navigate: noop,
        setReviewVideo: noop,
      }),
    ),
  );
}

function partial(language: Language = "en") {
  const call = conversation();
  if (!call.review) throw new Error("Missing review");
  const review = { ...call.review, state: "partial" as const, language, video: false };
  call.review = review;
  return { call, review };
}

it.each(["en", "ar"] as const)(
  "distinguishes a caption check from a paid refresh in %s",
  (language) => {
    const { call } = partial(language);
    const line = call.turns[1];
    if (!line) throw new Error("Missing turn");
    line.text = " ";
    const copy = messages[language];
    const html = render(call, language);
    expect(html).toContain(copy.captionGap);
    expect(html).toContain(copy.openCaption);
    expect(html).toContain(copy.noCaption);
    expect(html).toContain(copy.checkedWindows);
    expect(html).toContain(copy.refreshPartial);
    expect(html).toContain(copy.cost);
    expect(html).not.toContain(copy.retry);
    expect(html).not.toContain(copy.full);
  },
);

it("keeps the paid resume option for a real missing audio interval, even with a blank line", () => {
  const { call, review } = partial();
  const line = call.turns[0];
  if (!line) throw new Error("Missing turn");
  line.text = "";
  review.audioMissing = [[2000, 2300]];
  review.audioRanges = [
    [0, 2000],
    [2300, 17000],
  ];
  const html = render(call);
  expect(html).toContain(messages.en.openCaption);
  expect(html).toContain(messages.en.resume);
  expect(html).toContain(messages.en.retry);
  expect(html).not.toContain(messages.en.refreshPartial);
});

it("shows the running attempt without inviting a second paid request", () => {
  const call = conversation();
  if (!call.review) throw new Error("Missing review");
  call.review.state = "pending";
  const html = render(call);
  expect(html).toContain(messages.en.stop);
  expect(html).not.toContain(messages.en.full);
  expect(html).not.toContain(messages.en.retry);
});

it("never attributes recorded audio or frames to a text review", () => {
  const call = conversation();
  if (!call.review) throw new Error("Missing review");
  call.video = true;
  call.review.model = luna;
  call.review.videoFrames = [1200];
  const html = render(call);
  expect(html).toContain(messages.en.videoLocal);
  expect(html).not.toContain(messages.en.audio);
  expect(html).not.toContain(messages.en.video("1"));
});

it("explains a recording gap once and offers no retry for audio that was never saved", () => {
  const { call, review } = partial();
  call.status = "partial";
  call.ranges.you = [
    [0, 7000],
    [9000, 17000],
  ];
  review.checked = call.ranges.you;
  review.audioRanges = call.ranges.you;
  review.missing = [[7000, 9000]];
  const html = render(call);
  expect(html).toContain(messages.en.recordingGap);
  expect(html).not.toContain(messages.en.incomplete);
  expect(html).not.toContain(messages.en.unchecked);
  expect(html).not.toContain(messages.en.retry);
  expect(html).not.toContain(messages.en.empty);
});

it("keeps an explicit first request available on an interrupted local call", () => {
  const call = conversation();
  call.review = undefined;
  call.status = "partial";
  const html = render(call);
  expect(html).toContain(messages.en.recordingGap);
  expect(html).toContain(messages.en.confirm);
  expect(html).toContain(messages.en.cost);
  expect(html).not.toContain(messages.en.full);
});
