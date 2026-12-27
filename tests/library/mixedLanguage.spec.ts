import { expect, test } from "@playwright/test";
import { appointments } from "../fixtures/appointment";
import { checkSizes } from "../support/arabicLayout";
import { review } from "../support/conversation";
import { press } from "../support/desktop";
import { latest, reopen, requests, settle } from "../support/sessions";

test("an English name stays separate from the Arabic date when excerpts are visible", async ({
  page,
}) => {
  await appointments(page, "ar", 1, (call) => {
    call.title = "Client";
    call.scene = { listener: "Client", situation: "Ask about the repair." };
  });
  await press(page, "السجل");
  await press(page, "عرض مقتطفات");
  const details = page.locator(".library-description small bdi");
  await expect(details.first()).toHaveText("Client");
  await expect(details.first()).toHaveCSS("direction", "ltr");
  const stamp = await details.nth(1).innerText();
  expect(stamp).toMatch(/\d{4}/);
  await expect(page.locator(".library-remove")).toHaveAttribute(
    "aria-label",
    `حذف \u2068Client\u2069 · ${stamp}`,
  );
});

test("a requested re-review never receives or replaces the chosen language combination", async ({
  page,
}) => {
  await review(page);
  await settle(page);
  await press(page, "Call details");
  const picker = page.getByRole("combobox", { name: "Spoken language" });
  await picker.selectOption({ label: "Tunisian Arabic and French" });
  await expect.poll(async () => (await latest(page)).language).toBe("aeb+fr");
  expect(await requests(page)).toHaveLength(1);
  await press(page, "Retry review");
  await expect.poll(async () => (await requests(page)).length).toBe(2);
  await settle(page);
  expect(JSON.stringify(await requests(page))).not.toMatch(/aeb\+fr|languageEdited/);
  await reopen(page);
  await press(page, "Call details");
  await expect(picker).toHaveValue("aeb+fr");
});

for (const language of ["en", "ar"] as const) {
  const ar = language === "ar";
  test(`a speaker can compare the same combination of languages privately in ${language}`, async ({
    page,
  }) => {
    const combination = ar
      ? "العربية التونسية والفرنسية والإنجليزية"
      : "Tunisian Arabic, French and English";
    const line = "وقتاش يواتيك؟ Jeudi matin? Thursday?";
    await appointments(page, language, 4, (call) => {
      call.language = call.id === "appointment-1" ? "aeb+fr+en" : "Mixed";
      call.languageEdited = call.id === "appointment-1";
      const turn = call.turns[1];
      if (turn) turn.text = line;
    });
    await press(page, ar ? "السجل" : "History");
    await page.locator(".library-open").first().click();
    await press(page, ar ? "تفاصيل المكالمة" : "Call details");
    const spoken = page.getByRole("combobox", { name: ar ? "لغة الحديث" : "Spoken language" });
    await expect(spoken).toHaveValue("Mixed");
    await spoken.selectOption({ label: combination });
    await expect.poll(async () => (await latest(page)).languageEdited).toBe(true);
    await checkSizes(page);
    await expect(spoken).toHaveCSS("direction", ar ? "rtl" : "ltr");
    await expect(spoken.locator("option:checked")).toHaveText(combination);
    await page.keyboard.press("Escape");
    const quote = page.locator('[data-turn="turn-1"] .utterance');
    await expect(quote).toHaveText(line);
    await expect(quote).not.toHaveAttribute("lang", /.+/);
    await page.reload();
    await press(page, ar ? "الإحصاءات" : "Stats");
    await expect(page.locator(".library-scenario option")).toHaveCount(1);
    await expect(page.locator(".library-scenario option:checked")).toContainText(combination);
    await expect(page.locator(".library-examples [data-entry]")).toHaveCount(2);
    await expect(page.locator('[data-entry="call-appointment-4"]')).toBeVisible();
    expect(await requests(page)).toHaveLength(0);
  });
}
