import { expect, test } from "@playwright/test";
import { appointments } from "../fixtures/appointment";
import { checkSizes } from "../support/arabicLayout";
import { press } from "../support/desktop";
import { requests } from "../support/sessions";

for (const language of ["en", "ar"] as const) {
  const ar = language === "ar";
  test(`pace comparison opens an eligible reply with its measurements in ${language}`, async ({
    page,
  }) => {
    const text = ar
      ? "نحبّ نبدّل الموعد ونجي غدوة مع العشرة في الصباح."
      : "Could we move the appointment to Thursday morning please?";
    await appointments(page, language, 3, (call) => {
      const turn = call.turns[3];
      const m = call.measured[1];
      if (!turn || !m) throw new Error("Missing sample");
      turn.startMs = m.startMs = 10200;
      turn.text = text;
      m.delivery.spanMs = 6000;
      m.delivery.speechMs = 5450;
      if (call.id === "appointment-1")
        call.measures.push({ kind: "overlap", startMs: 10500, endMs: 10900 });
    });
    await page.setViewportSize({ width: 760, height: 580 });
    await press(page, ar ? "الإحصاءات" : "Stats");
    const choice = page.getByRole("combobox", { name: ar ? "ما تريد قياسه" : "What to measure" });
    await expect(choice).toHaveCount(0);
    await press(page, ar ? "طريقة الكلام" : "Delivery");
    await choice.selectOption("pace");
    await expect(page.locator(".library-examples button")).toHaveCount(2);
    const example = page.locator('[data-entry="call-appointment-3"]');
    await expect(example).toContainText(text);
    await expect(example).toContainText("90");
    await checkSizes(page);
    await example.click();
    await expect(page.locator(".moment-source .quotation")).toHaveText(text);
    const evidence = page.locator(".delivery-evidence");
    await expect(evidence).toHaveAttribute("open", "");
    await expect(evidence).toContainText("90");
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
    await expect(choice).toHaveValue("pace");
    await expect(example).toBeFocused();
    expect(await requests(page)).toEqual([]);
  });
}
