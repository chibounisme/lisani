import { expect, it } from "vitest";
import { conversation } from "../../../tests/fixtures/conversation";
import { retryScene } from "./retryScene";

it("uses only the lead-up to the response for a linked retry", () => {
  const call = conversation();
  const answer = call.turns[3];
  if (!answer) throw new Error("Missing answer");
  const launch = retryScene(call, answer, "ar");
  expect(launch?.prior?.map((t) => t.text)).toEqual(call.turns.slice(0, 3).map((t) => t.text));
  expect(launch?.parentAt).toBe(answer.startMs);
  expect(launch?.parentId).toBe(call.id);
  expect(JSON.stringify(launch)).not.toMatch(/Only on my device|Friday it is|would be good for me/);
  expect(retryScene({ ...call, parentId: "previous" }, answer, "en")).toBeUndefined();
  if (call.turns[2]) call.turns[2].text = "";
  expect(retryScene(call, answer, "en")).toBeUndefined();
});

it("does not send a partially heard partner reply as context for a paid retry", () => {
  const call = conversation();
  const answer = call.turns[1];
  const question = call.turns[0];
  if (!answer || !question) throw new Error("Missing opening exchange");
  expect(retryScene(call, answer, "en")?.prior).toEqual([
    { speaker: "partner", text: question.text },
  ]);
  question.endMs = answer.startMs + 20;
  expect(retryScene(call, answer, "en")).toBeUndefined();
});
