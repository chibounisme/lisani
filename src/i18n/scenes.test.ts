import { expect, it } from "vitest";
import { preparedScenarios } from "../conversation/scenes";
import { arabicScene, sceneTitle } from "./scenes";

it("localizes each prepared conversation without modifying the original scene", () => {
  for (const { id, title, scene } of preparedScenarios) {
    expect(sceneTitle("en", id)).toBe(title);
    expect(sceneTitle("ar", id)).toMatch(/\p{Script=Arabic}/u);
    expect(arabicScene(scene).situation).toMatch(/\p{Script=Arabic}/u);
    expect(arabicScene(scene)).not.toBe(scene);
  }
});

it("leaves a personal rehearsal alone even if it matches a written exercise", () => {
  const draft = { situation: preparedScenarios[0].scene.situation };
  expect(arabicScene(draft)).toBe(draft);
});
