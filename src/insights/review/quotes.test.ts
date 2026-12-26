import { expect, it } from "vitest";
import { conservativeEdit, exactQuote, omitsNegation } from "./quotes";

it("requires a single exact fragment of whole words and amounts", () => {
  const line = "غدوة، ١٢٫٥٠ د. Je paie 15 € à 17:45. J’ai dit ١٠،٥ ٪.";
  for (const quote of ["غدوة", "١٢٫٥٠", "Je paie 15 €", "17:45", "١٠،٥ ٪"]) {
    expect(exactQuote(line, quote), quote).toBe(true);
  }
  for (const quote of ["غدو", "١٢", "٥٠", "15", "17", "45", "١٠", "٥", "١٠،٥", "ai", " ", "."]) {
    expect(exactQuote(line, quote), quote).toBe(false);
  }
  for (const amount of ["$ 15", "€15", "− 15", "+15", "15 %", "-15", "5/15"]) {
    expect(exactQuote(amount, "15"), amount).toBe(false);
  }
  expect(exactQuote("I I booked", "I")).toBe(false);
  expect(exactQuote("I I booked", "I I")).toBe(true);
  expect(exactQuote("b-b-booked", "booked")).toBe(false);
});

it.each([
  ["I don’t want to cancel.", "want to cancel"],
  ["I said never next Friday.", "next Friday"],
  ["Je ne veux pas annuler.", "annuler"],
  ["Je n’ai pas de carte.", "de carte"],
  ["ما نحبّش نلغّي الموعد.", "نلغّي الموعد"],
  ["موش نهار الثلاثاء، نحب الخميس.", "نهار الثلاثاء"],
  ["وما نحبّش نلغّي الموعد.", "نلغّي الموعد"],
  ["وموش نهار الثلاثاء.", "نهار الثلاثاء"],
  ["فَلا أستطيع الحضور.", "أستطيع الحضور"],
  ["نحبّ قهوة بلا سكّر.", "سكّر"],
  ["بدون حليب.", "حليب"],
  ["لَنْ أذهب غدًا.", "أذهب غدًا"],
])("does not turn a refusal into an affirmative quote in %s", (line, quote) => {
  expect(omitsNegation(line, quote)).toBe(true);
  expect(omitsNegation(line, line)).toBe(false);
});

it("permits a correction after a separate clause", () => {
  expect(omitsNegation("Not Tuesday. Thursday works.", "Thursday works")).toBe(false);
  expect(omitsNegation("موش نهار الثلاثاء، نحب الخميس.", "نحب الخميس")).toBe(false);
  expect(omitsNegation("وموش نهار الثلاثاء، نحب الخميس.", "نحب الخميس")).toBe(false);
});

it("prefers replay to changing names, dates, negation, amounts or dialect", () => {
  const original = "Nour didn’t ask for a appointment on 02/03 at €20.";
  const edit = original.replace("a appointment", "an appointment");
  expect(conservativeEdit(original, edit)).toBe(edit);
  for (const wording of [
    edit.replace("Nour", "Noor"),
    edit.replace("didn’t", "did"),
    edit.replace("02/03", "03/02"),
    edit.replace("€20", "€30"),
    original,
  ])
    expect(conservativeEdit(original, wording)).toBe("");
  expect(conservativeEdit("غدوة مع العشرة", "غدًا في العاشرة")).toBe("");
  expect(conservativeEdit("At moment", "At the moment")).toBe("");
  expect(conservativeEdit("at moment", "at the moment")).toBe("at the moment");
  expect(conservativeEdit("a hotel", "an hotel")).toBe("");
  expect(conservativeEdit("a user", "an user")).toBe("");
});
