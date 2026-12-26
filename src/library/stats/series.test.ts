import { describe, expect, it } from "vitest";
import { astra, luna, type Outline } from "../../records/call";
import { groups, initial, median } from "./series";

const scene = { situation: "Move my appointment", listener: "Receptionist" };
const complete = { state: "complete", version: 1, model: astra } as const;
function call(createdMs: number, fields: Partial<Outline> = {}): Outline {
  return {
    id: String(createdMs),
    createdMs,
    durationMs: 60_000,
    scene,
    language: "English",
    status: "complete",
    video: false,
    speechMs: 8000,
    result: complete,
    goal: "yes",
    goalAt: 0,
    clarity: "partly",
    clarityAt: 48_600,
    ...fields,
  };
}

describe("similar calls", () => {
  it("matches the full scene, role and spoken language without merging dialects", () => {
    const group = groups([
      call(1),
      call(2, { language: "en" }),
      call(3, { scene: { ...scene, situation: "Confirm an appointment" } }),
      call(4, { scene: { ...scene, listener: "Manager" } }),
      call(5, { language: "Arabic" }),
      call(6, { language: "Tunisian Arabic" }),
      call(7, { language: "aeb" }),
    ]);
    expect(group.map((g) => g.count)).toEqual([2, 1, 1, 1, 2]);
    expect(group[0]?.series.goal.points.map((p) => p.call.id)).toEqual(["7", "6"]);
  });
  it("leaves retries, interrupted calls and undetermined languages in History", () => {
    const group = groups([
      call(1),
      call(1),
      call(2, { parentId: "1" }),
      call(3, { status: "partial" }),
      call(4, { status: "live" }),
      call(5, { language: "Mixed languages" }),
      call(6, { language: "Unknown" }),
      call(7, { language: "" }),
      call(8, { scene: { ...scene, situation: " " } }),
      call(9, { durationMs: 0 }),
    ]);
    expect(group.map((g) => g.latest.id)).toEqual(["1"]);
    expect(group[0]?.count).toBe(1);
  });
  it("compares only calls with the same confirmed combination of languages", () => {
    const sessions = ["aeb+fr", "Mixed", "aeb", "fr", "aeb+en", "fr+en", "aeb+fr+en", "aeb+fr"];
    const result = groups(sessions.map((language, i) => call(i + 1, { language })));
    expect(result.map((g) => g.count)).toEqual([2, 1, 1, 1, 1, 1]);
    expect(result[0]?.series.goal.points.map((p) => p.call.id)).toEqual(["8", "1"]);
  });
  it("keeps counterexamples but never combines reviewer versions or unanchored judgments", () => {
    const [g] = groups([
      call(1, { result: { ...complete, model: luna } }),
      call(2, { result: { ...complete, version: 2 } }),
      call(3, { result: { ...complete, state: "partial" } }),
      call(4, { result: { ...complete, state: "stale" } }),
      call(5, { goal: "insufficient" }),
      call(6, { goalAt: undefined }),
      call(7, { goalAt: 60_000 }),
      call(8, { goal: "no", goalAt: 12_000 }),
      call(9, { goal: "partly" }),
      call(10),
    ]);
    expect(g?.count).toBe(10);
    expect(g?.series.goal.points.map((p) => [p.value, p.at])).toEqual([
      ["yes", 0],
      ["partly", 0],
      ["no", 12_000],
    ]);
    expect(g?.series.clarity.points).toHaveLength(6);
    expect(g?.series.clarity.points[0]?.at).toBe(48_600);
  });
  it("keeps each model's evidence separate and retains the previous comparison after the first switch", () => {
    const prior = Array.from({ length: 40 }, (_, i) => call(i + 1));
    const next = call(41, { result: { ...complete, model: luna }, goal: "no" });
    const otherVersion = call(42, { result: { ...complete, version: 2 }, goal: "partly" });
    const group = groups([...prior, next, otherVersion])[0];
    expect(group?.series.goal.points).toHaveLength(40);
    expect(
      group?.series.goal.choices?.map(({ reviewer, points }) => [
        reviewer.model,
        reviewer.version,
        points.length,
        points[0]?.value,
      ]),
    ).toEqual([
      [astra, 2, 1, "partly"],
      [luna, 1, 1, "no"],
      [astra, 1, 40, "yes"],
    ]);
    const latest = call(43, { result: { ...complete, model: luna } });
    const updated = groups([...prior, next, otherVersion, latest])[0];
    expect(updated?.series.goal.reviewer?.model).toBe(luna);
    expect(updated?.series.goal.points.map((p) => p.call.id)).toEqual(["43", "41"]);
    expect(updated?.series.ease.choices).toBeUndefined();
  });
  it("preserves private answers without opening them by default", () => {
    const data = groups([
      call(1, { ease: "easy", result: undefined }),
      call(2, { ease: "hard", result: undefined }),
      call(3, { language: "French" }),
    ]);
    const first = initial(data);
    expect(first.metric).toBe("goal");
    expect(first.group?.latest.id).toBe("3");
    const personal = data.find((g) => g.latest.id === "2");
    expect(personal?.series.ease.points.map((p) => p.value)).toEqual(["hard", "easy"]);
    expect(personal?.series.ease.reviewer).toBeUndefined();
    expect(initial(personal ? [personal] : []).metric).toBe("goal");
    expect(initial([]).group).toBeUndefined();
  });
  it("weights calls equally, preserves zero pauses and omits invalid spans", () => {
    const delivery = { atMs: 1500, speechMs: 4000, spanMs: 5000, pauses: 0 };
    const [g] = groups([
      call(1, { delivery }),
      call(2, { delivery: { ...delivery, spanMs: 15_000, pauses: 2 } }),
      call(3, { delivery: { ...delivery, spanMs: 4999 } }),
      call(4, { delivery: { ...delivery, pauses: -1 } }),
      call(5, { delivery: { ...delivery, spanMs: 0 } }),
      call(6, { delivery: { ...delivery, speechMs: 6000 } }),
    ]);
    const points = g?.series.delivery.points ?? [];
    expect(points.map((p) => [p.value, p.at])).toEqual([
      [8, 1500],
      [0, 1500],
    ]);
    expect(median(points)).toBe(4);
    expect(median([...points, ...points.slice(1)])).toBe(0);
    expect(median([])).toBeUndefined();
  });
});
