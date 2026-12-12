import type { Answer } from "../practice/useAnswers";
import { matchingChoice } from "./calls";
import type { Attempt, Turn } from "./modes";

export function missingAnswer(answer: Answer) {
  if (!answer.take) return !answer.text.trim();
  if (answer.take.interrupted) return true;
  return !answer.pending && answer.signal !== "usable";
}

export function testHandoff(turn: Turn, answer: Answer) {
  if (missingAnswer(answer)) return "missing";
  const choices = turn.choices ?? [];
  if (answer.pending && (!answer.delivery || choices.length > 1)) return "waiting";
  if (choices.length === 1 && choices[0]) return choices[0];
  return matchingChoice(choices, answer.text) ?? "unclear";
}

export function incomplete(items: Attempt[]) {
  return items.map((item) => (item.test ? { ...item, incomplete: true } : item));
}

export function reviewable(items: Attempt[], answers: Answer[]) {
  const unchecked = items.some(({ test, turn, selection }, index) => {
    const answer = answers[index];
    if (!test || !answer) return false;
    if (missingAnswer(answer)) return true;
    return selection?.match && matchingChoice(turn.choices ?? [], answer.text) !== selection;
  });
  return unchecked ? incomplete(items) : items;
}
