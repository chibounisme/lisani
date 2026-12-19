import { expect, it } from "vitest";
import { sceneIssue, situationIssue } from "./scenes";

const situation = "Ask my manager and mention my team’s plans.";
it.each([
  "My manager",
  "  Team lead ",
  "Head of sales and marketing",
  "مديري",
  "زميلي Sam",
  "The client's representative",
])("allows one listener with context about others (%s)", (listener) => {
  expect(sceneIssue({ situation, listener })).toBeUndefined();
});
it.each([
  "",
  "myself",
  "my team",
  "my manager and my client",
  "Sara, Noor",
  "my parents",
  "الأصدقاء والمدير",
  "فريقي",
  "ليلى ونور",
  "les amis",
  "mis amigos",
  "A\nB",
])("asks for one person for %s", (listener) => {
  expect(sceneIssue({ situation, listener })).toBe("onePerson");
});
it("blocks credentials in either field and enforces both limits", () => {
  expect(sceneIssue({ situation, listener: "sk-not-a-real-key" })).toBe("secret");
  expect(situationIssue("  sk-not-a-real-key ")).toBe("secret");
  expect(situationIssue("  ")).toBe("missingScene");
  expect(situationIssue("a".repeat(601))).toBe("missingScene");
  expect(sceneIssue({ situation, listener: "a".repeat(121) })).toBe("onePerson");
  expect(situationIssue("Ask for\nmore time.")).toBeUndefined();
});
