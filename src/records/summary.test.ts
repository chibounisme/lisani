import { expect, it } from "vitest";
import { conversation } from "../../tests/fixtures/conversation";
import { outline } from "./summary";

it("links paused speech to the actual pause in a later answer", () => {
  const call = conversation();
  const data = outline(call);
  expect(data.delivery).toEqual({ speechMs: 8400, spanMs: 10400, pauses: 1, atMs: 11400 });
  expect(data.excerpts?.delivery).toBe(call.turns[3]?.text);
  expect(data.excerpts?.goal).toBe(call.turns[3]?.text);
  expect(data.firstLine).toBe(call.turns[1]?.text);
  expect(JSON.stringify(data)).not.toContain("Only on my device");
});

it("uses only clean speech and never presents missing samples as zero pauses", () => {
  const call = conversation();
  for (const kind of ["clipping", "overlap", "mute", "gap"] as const) {
    expect(
      outline({ ...call, measures: [{ kind, startMs: 13220, endMs: 13300 }] }).delivery,
    ).toMatchObject({ spanMs: 5200, pauses: 0, atMs: 1000 });
  }
  for (const track of ["you", "partner"] as const) {
    expect(
      outline({ ...call, gaps: [{ track, startMs: 2500, endMs: 12700, reason: "missing" }] })
        .delivery,
    ).toBeUndefined();
  }
  call.ranges.you = [];
  expect(outline(call).delivery).toBeUndefined();
});

it("does not use disputed or stale conclusions", () => {
  const call = conversation();
  call.decisions["verdict-goal"] = { state: "dismiss" };
  expect(outline(call).goal).toBeUndefined();
  expect(outline(call).excerpts?.goal).toBeUndefined();
  expect(outline(call).clarity).toBe("yes");
  if (call.review) call.review.state = "stale";
  expect(outline(call).clarity).toBeUndefined();
  expect(outline(call).clarityAt).toBeUndefined();
});

it("keeps at most the first chosen example and omits dismissed findings", () => {
  const call = conversation();
  call.decisions = {
    "first-repeat-1120-1700": { state: "dismiss" },
    "second-success-9000-11000": { state: "keep" },
  };
  expect(outline(call).kept).toEqual({ atMs: 9000, quote: call.turns[3]?.text, kind: "success" });
});
