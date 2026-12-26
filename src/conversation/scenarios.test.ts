import { expect, test } from "vitest";
import { scenarios, scenarioTitle } from "./scenarios";
import { sceneIssue } from "./scenes";

test("presets have distinct, valid single-person scenes in either interface language", () => {
  expect(scenarios.map(({ scene }) => scene.listener)).toEqual([
    "Barista",
    "Receptionist",
    "New coworker",
    "My manager",
    "Job interviewer",
  ]);
  expect(new Set(scenarios.map(({ scene }) => scene.situation)).size).toBe(5);
  for (const { scene, en, ar } of scenarios) {
    expect(sceneIssue(scene)).toBeUndefined();
    expect(scenarioTitle({ ...scene }, "en")).toBe(en);
    expect(scenarioTitle({ ...scene }, "ar")).toBe(ar);
  }
});
test("existing custom scenes retain their saved description", () => {
  const original = { situation: "Plan a field trip", listener: "Teacher" };
  expect(scenarioTitle(original, "ar")).toBe(original.situation);
});
