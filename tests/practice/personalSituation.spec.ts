import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { ready } from "../support/conversation";
import { press } from "../support/desktop";
import { stored } from "../support/features";

for (const lang of ["en", "ar"] as const) {
  const ar = lang === "ar";
  const choose = ar ? "موقف من اختياري" : "Use my own situation";
  const start = ar ? "ابدأ" : "Start";
  test(`a personal goal stays local until Start, with a direct way back in ${lang}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 620, height: 580 });
    await ready(page, {}, {}, { appLanguage: lang });
    const radio = page.getByRole("radio", { checked: true });
    await expect(radio).toBeChecked();
    await expect(page.getByRole("textbox")).toHaveCount(0);
    await press(page, choose);
    const listener = page.getByRole("textbox").first();
    const situation = page.getByRole("textbox").last();
    await expect(listener).toBeFocused();
    for (const input of [listener, situation]) {
      await expect(input).toHaveCSS("direction", ar ? "rtl" : "ltr");
      await input.fill(ar ? "Client" : "العميل");
      await expect(input).toHaveCSS("direction", ar ? "ltr" : "rtl");
      await input.clear();
      await expect(input).toHaveCSS("direction", ar ? "rtl" : "ltr");
    }
    await expect(page.getByRole("button", { name: start, exact: true })).toBeInViewport();
    expect(await stored(page, "sceneShared")).toBeNull();
    await press(page, ar ? "اختر من القائمة" : "Choose from the list");
    await expect(radio).toBeFocused();
    await press(page, choose);
    const name = ar ? "صاحب المنزل" : "My landlord";
    const goal = ar
      ? "نحب نحدّد موعد باش نصلّحوا تسرّب الماء."
      : "Get a time for the leak to be fixed.";
    await listener.fill(name);
    await situation.fill(goal);
    const results = await new AxeBuilder({ page })
      .include(".personal-situation")
      .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
      .analyze();
    expect(results.violations.map((v) => v.id)).toEqual([]);
    expect(await stored(page, "sceneShared")).toBeNull();
    expect(await stored(page, "conversationStarts")).toBeNull();
    expect(await stored(page, "micStarts")).toBeNull();
    await press(page, start);
    await expect(page.getByRole("meter")).toBeVisible();
    expect(JSON.parse((await stored(page, "sceneShared")) ?? "null")).toEqual({
      listener: name,
      situation: goal,
    });
    expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain(goal);
    await expect(page.locator(".call-header strong")).toHaveText(name);
  });
}

test("a credential or invalid role never opens a conversation", async ({ page }) => {
  await ready(page);
  await press(page, "Use my own situation");
  const person = page.getByRole("textbox").first();
  const goal = page.getByRole("textbox").last();
  await goal.fill("Check my appointment.");
  await press(page, "Start");
  await expect(page.getByRole("alert")).toContainText("one person");
  await expect(person).toBeFocused();
  await person.fill("Assistant");
  await goal.fill("sk-not-a-real-key");
  await press(page, "Start");
  await expect(page.getByRole("alert")).toContainText("Remove any API keys");
  await expect(goal).toBeFocused();
  expect(await stored(page, "sceneShared")).toBeNull();
  expect(await stored(page, "conversationStarts")).toBeNull();
});
