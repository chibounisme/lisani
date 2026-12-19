import { containsKey, type Scene } from "./api";
import patterns from "./listener.json" with { type: "json" };

export const situationLimit = 600;
export const listenerLimit = 120;
export const emptyScene: Scene = { situation: "", listener: "" };
const group = new RegExp(patterns.group.join("|"), "u");
const list = new RegExp(patterns.list.join("|"), "u");
const role = new RegExp(patterns.role.join("|"), "u");

export function situationIssue(text: string) {
  if (containsKey(text)) return "secret";
  if (
    !text.trim() ||
    /[^\P{Cc}\t\r\n]/u.test(text.trim()) ||
    Array.from(text.trim()).length > situationLimit
  )
    return "missingScene";
}

export function sceneIssue({ situation, listener }: Scene) {
  if (containsKey(listener)) return "secret";
  const issue = situationIssue(situation);
  if (issue) return issue;
  const name = listener.trim().toLowerCase().replace(/\s+/gu, " ");
  // Only the chosen role is singular. People mentioned in the situation can stay.
  if (
    !/\p{L}/u.test(name) ||
    /\p{Cc}/u.test(listener.trim()) ||
    Array.from(listener.trim()).length > listenerLimit ||
    group.test(name) ||
    (list.test(name) && !role.test(name))
  )
    return "onePerson";
}
