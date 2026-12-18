import { expect, test } from "vitest";
import { sampleScene, samples } from "./samples";

test("every choice forms a distinct conversation with the selected listener and goal", () => {
  const scenes = new Set<string>();
  for (const sample of samples) {
    expect(sample.goals.length).toBeGreaterThanOrEqual(3);
    for (const goal of sample.goals) {
      const scene = sampleScene(sample, goal);
      expect(scene.situation).toBe(`I want to ${sample.purpose} so that I can ${goal}.`);
      expect(scene.goal).toBe(goal);
      expect(scene.listener).toBe(sample.caller);
      expect(scenes.has(scene.situation)).toBe(false);
      scenes.add(scene.situation);
    }
  }
});
