import { expect, type Page, test } from "@playwright/test";
import { hangUp } from "./conversation";
import { openDesktop, press } from "./desktop";
import { command, enlargeText, stored } from "./features";
import { enterKey } from "./onboarding";

async function arabic(page: Page, firstRun = false) {
  await page.addInitScript(() => {
    localStorage.setItem("lisani.preferences.v1", JSON.stringify({ appLanguage: "ar" }));
  });
  await openDesktop(page, { mac: true, firstRun, updates: "available" });
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
}

async function frames(page: Page, selector: string) {
  return page.locator(selector).evaluateAll((nodes) =>
    nodes.map((node) => {
      const { x, y, width, height } = node.getBoundingClientRect();
      return { x, y, width, height };
    }),
  );
}

async function check(page: Page) {
  await page.mouse.move(0, 0);
  const issues = await page.evaluate(() => {
    const issues: string[] = [];
    if (/[\u0660-\u0669\u06F0-\u06F9]/u.test(document.body.textContent))
      issues.push("Expected digits 0–9");
    for (const node of document.querySelectorAll<HTMLElement>(
      "main, .page, .intro-body, .settings-group, .surface, .segments, .setting, .actions, h1, button, .setting select, .scenarios label, .sidebar, .breath-content,.breath-wave",
    )) {
      if (!node.offsetWidth) continue;
      const { left, right, top, bottom } = node.getBoundingClientRect();
      const label = `${node.tagName}.${node.className}`;
      if (node.scrollWidth > node.clientWidth + 1 || left < -1 || right > innerWidth + 1)
        issues.push(`${label} width`);
      if (
        node.matches("button,h1,.breath-wave") &&
        (top < -1 || bottom > innerHeight + 1 || node.scrollHeight > node.clientHeight + 1)
      )
        issues.push(`${label} height ${[top, bottom, node.scrollHeight, node.clientHeight]}`);
      if (node.matches("button, .setting select") && !node.matches(":disabled")) {
        const hit = document.elementFromPoint((left + right) / 2, (top + bottom) / 2);
        if (!node.contains(hit)) issues.push(`${label} covered by ${hit?.className}`);
      }
    }
    return issues;
  });
  expect.soft(issues).toEqual([]);
}

for (const [width, height, enlarged] of [
  [760, 580, true],
  [1136, 691, true],
  [1136, 782, false],
] as const) {
  test(`Arabic pages and tabs keep their positions at ${width}×${height}`, async ({ page }) => {
    await page.emulateMedia({
      colorScheme: enlarged ? "light" : "dark",
      contrast: enlarged ? "more" : "no-preference",
    });
    await page.setViewportSize({ width, height });
    await arabic(page);
    if (enlarged) await enlargeText(page);
    const rail = await frames(page, ".sidebar button");
    await check(page);
    await expect(page.getByRole("radio").first()).toHaveCSS("direction", "rtl");
    await command(page, "sidebar");
    await expect(page.locator("aside")).toHaveCount(0);
    await check(page);
    await command(page, "sidebar");
    await press(page, "التقدّم");
    const heading = () =>
      page.locator(".page-header h1").evaluate((element) => {
        const { right, top } = element.getBoundingClientRect();
        return { right, top };
      });
    const header = await heading();
    await check(page);
    expect.soft(await frames(page, ".sidebar button")).toEqual(rail);
    for (const label of ["الاستخدام", "الإعدادات"]) {
      await press(page, label);
      await expect(page.getByRole("heading", { name: label, exact: true })).toBeVisible();
      await check(page);
      expect.soft(await frames(page, ".sidebar button")).toEqual(rail);
      expect.soft(await heading()).toEqual(header);
    }
    const card = ".settings > .segments button,.page-header";
    const initial = await frames(page, card);
    for (const label of ["إعدادات الذكاء الاصطناعي", "المحادثة", "عام"]) {
      await press(page, label);
      await check(page);
      expect.soft(await frames(page, card)).toEqual(initial);
    }
    await press(page, "المساعدة");
    await press(page, "حول لساني");
    await press(page, "التحقق من وجود تحديثات");
    await expect(page.getByRole("button", { name: "لاحقًا" })).toBeVisible();
    await check(page);
    await press(page, "لاحقًا");
    await page.keyboard.press("Escape");
    await command(page, "shortcuts");
    await check(page);
    await page.keyboard.press("Escape");
    await press(page, "التدريب");
    await press(page, "التنفّس");
    await check(page);
    await press(page, "ابدأ");
    await check(page);
    await expect(page.getByRole("button", { name: "إيقاف مؤقت" })).toBeVisible({ timeout: 6000 });
    await check(page);
    await page.keyboard.press("Escape");
    await expect(page.getByRole("radio").first()).toBeVisible();
  });
}

test("Arabic setup keeps Back at the top right as the key and microphone change", async ({
  page,
}) => {
  await page.setViewportSize({ width: 760, height: 580 });
  await arabic(page, true);
  await enlargeText(page);
  await press(page, "لنبدأ");
  await check(page);
  const name = page.getByRole("textbox");
  await expect(name).toHaveCSS("direction", "rtl");
  await name.fill("Mira نور");
  await expect(name).toHaveCSS("direction", "ltr");
  await name.clear();
  await expect(name).toHaveCSS("direction", "rtl");
  await name.fill("Mira نور");
  await press(page, "متابعة");
  await expect(page.getByLabel("مفتاح OpenAI API", { exact: true })).toBeInViewport({ ratio: 1 });
  const next = page.getByRole("button", { name: "اتصل", exact: true });
  await expect(next).toBeDisabled();
  const anchors = ".page-header, .onboarding .intro-back";
  const before = await frames(page, anchors);
  await check(page);
  await enterKey(page);
  await expect(next).toBeEnabled();
  expect.soft(await frames(page, anchors)).toEqual(before);
  await check(page);
  await next.click();
  await expect(page.getByRole("button", { name: "تم" })).toBeEnabled();
  const back = page.getByRole("button", { name: "رجوع", exact: true });
  await expect(back).toBeInViewport({ ratio: 1 });
  const box = await back.boundingBox();
  expect(box?.x).toBeGreaterThan(380);
  expect(box?.y).toBeLessThan((await page.getByRole("heading").boundingBox())?.y ?? 0);
  await check(page);
  const ready = await frames(page, anchors);
  await expect(page.getByRole("heading", { name: "تحقّق من الميكروفون" })).toBeVisible();
  const microphone = page.getByRole("combobox", { name: "الميكروفون" });
  await microphone.selectOption("usb");
  await expect(page.getByRole("button", { name: "تم" })).toBeEnabled();
  await check(page);
  expect.soft(await frames(page, anchors)).toEqual(ready);
  await back.click();
  await expect(page.getByRole("heading", { name: "الاتصال بـ OpenAI" })).toBeFocused();
  await expect(next).toBeEnabled();
  await next.click();
  await expect(microphone).toHaveValue("usb");
});

test("Arabic setup opens Practice without preselecting or sharing a scenario", async ({ page }) => {
  await page.setViewportSize({ width: 760, height: 580 });
  await arabic(page, true);
  await enlargeText(page);
  await press(page, "لنبدأ");
  await page.getByRole("textbox").fill("نور Mira");
  await press(page, "متابعة");
  await enterKey(page);
  await press(page, "اتصل");
  await press(page, "تم");
  const scenario = page.getByRole("radio", { name: "تغيير موعد" });
  await expect(page.getByRole("button", { name: "ابدأ" })).toBeDisabled();
  await check(page);
  await scenario.check();
  await expect(scenario).toBeChecked();
  await expect(page.getByRole("textbox")).toHaveCount(0);
  await check(page);
  expect(await stored(page, "conversationStarts")).toBeNull();
  await press(page, "ابدأ");
  await expect(page.getByRole("button", { name: "كتم الصوت", exact: true })).toBeEnabled();
  await expect(page.getByRole("meter")).toBeVisible();
  expect(JSON.parse((await stored(page, "sceneShared")) ?? "null")).toEqual({
    situation: expect.stringContaining("move my Tuesday appointment"),
    listener: "Receptionist",
  });
  await check(page);
  await hangUp(page, "ar");
});

test("switching languages during setup keeps the profile and updates key validation", async ({
  page,
}) => {
  await openDesktop(page, { firstRun: true });
  await press(page, "Get started");
  const name = page.getByRole("textbox");
  await name.fill("نور Mira");
  await press(page, "العربية");
  await expect(name).toHaveValue("نور Mira");
  await expect(name).toHaveCSS("direction", "rtl");
  await expect(page.getByRole("combobox")).toHaveCount(0);
  await press(page, "متابعة");
  const key = page.locator('input[type="password"]');
  await expect(key).toHaveCSS("direction", "ltr");
  await key.fill("invalid");
  await expect(key).toHaveCSS("direction", "ltr");
  await press(page, "اتصل");
  await expect(key).toHaveValue("");
  await expect(page.getByRole("alert")).toContainText("أدخل مفتاح");
  await press(page, "English");
  await expect(page.getByRole("alert")).toContainText("Enter the full");
  await enterKey(page);
  await press(page, "Connect");
  await press(page, "العربية");
  await expect(page.getByRole("button", { name: "تم" })).toBeEnabled();
});
