import { expect, it } from "vitest";
import type { Finding } from "../../records/call";
import { observation, strategy } from "./coaching";
import { labels } from "./labels";

const moment: Finding = {
  kind: "movement",
  movement: "lip_contact",
  turnId: "turn-1",
  startMs: 820,
  endMs: 1200,
  evidenceId: "",
  quote: "نشوفك jeudi",
  explanation: "This happened twice because you were anxious.",
  suggestion: "",
};

function observe(finding: Finding, language: "en" | "ar") {
  return observation({ ...finding, id: "n", finding }, language);
}

it("describes what moved without guessing a count, cause or difficulty", () => {
  expect(observe(moment, "en")).toBe("Your lips appear to come together here.");
  expect(observe(moment, "ar")).toBe("يبدو أن شفتيك تنطبقان هنا.");
  expect(observe({ ...moment, movement: "none" }, "ar")).toBe(labels.ar.movement);
  expect(strategy(moment, "en", false)).toBeUndefined();
  expect(strategy(moment, "ar", true)).toContain("إن أردت");
});

it("offers a clarity strategy only when there is a reply for the speaker to check", () => {
  const finding: Finding = {
    ...moment,
    kind: "clarity",
    movement: "none",
    strategy: "request",
    explanation: "The other person asked what you needed.",
  };
  expect(strategy(finding, "en", false)).toBeUndefined();
  const linked = { ...finding, evidenceId: "reply-1" };
  expect(strategy(linked, "ar", false)).toBe("ابدأ بطلبك ثم اشرح السبب.");
  expect(observe(linked, "ar")).toBe(finding.explanation);
});
