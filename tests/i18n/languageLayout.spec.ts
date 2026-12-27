import { expect, type Page, test } from "@playwright/test";
import { hangUp } from "../support/conversation";
import { openDesktop, press } from "../support/desktop";
import { command, enlargeText, stored } from "../support/features";
import { enterKey } from "../support/onboarding";

async function arabic(page: Page, micAccess?: "prompt" | "unknown") {
  await page.addInitScript(() => {
    localStorage.setItem("lisani.preferences.v1", JSON.stringify({ appLanguage: "ar" }));
  });
  await openDesktop(page, { firstRun: !!micAccess, micAccess, updates: "available" });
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
    const panel = document.querySelector(".content");
    const y = panel?.scrollTop;
    if (/[\u0660-\u0669\u06F0-\u06F9]/u.test(document.body.textContent))
      issues.push("Expected digits 0–9");
    for (const node of document.querySelectorAll<HTMLElement>(
      "main, .page, .intro-body, .settings-group, .surface, .segments, .setting, .actions, h1, button, .setting select, .setting input, .scenarios label, .sidebar, .breath-content,.breath-wave",
    )) {
      if (!node.offsetWidth || node.closest("[inert]")) continue;
      if (node.matches(".settings button,.settings select,.settings input")) {
        node.scrollIntoView({ block: "nearest" });
      }
      const { left, right, top, bottom } = node.getBoundingClientRect();
      const label = `${node.tagName}.${node.className}`;
      if (node.scrollWidth > node.clientWidth + 1 || left < -1 || right > innerWidth + 1)
        issues.push(`${label} width`);
      if (
        node.matches("button,h1,.breath-wave,.setting input,.setting select") &&
        (top < -1 || bottom > innerHeight + 1 || node.scrollHeight > node.clientHeight + 1)
      )
        issues.push(`${label} height ${[top, bottom, node.scrollHeight, node.clientHeight]}`);
      if (node.matches("button, .setting select, .setting input") && !node.matches(":disabled")) {
        const hit = document.elementFromPoint((left + right) / 2, (top + bottom) / 2);
        if (!node.contains(hit)) issues.push(`${label} covered by ${hit?.className}`);
      }
    }
    if (panel && y !== undefined) panel.scrollTop = y;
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
    await page.clock.install();
    await arabic(page);
    if (enlarged) await enlargeText(page);
    const rail = await frames(page, ".sidebar button");
    await check(page);
    await expect(page.getByRole("radio").first()).toHaveCSS("direction", "rtl");
    await command(page, "sidebar");
    await expect(page.getByRole("complementary")).toHaveCount(0);
    await check(page);
    await command(page, "sidebar");
    const heading = () =>
      page.getByRole("heading", { level: 1 }).evaluate((element) => {
        const { right, top } = element.getBoundingClientRect();
        return { right, top };
      });
    for (const pair of [["السجل", "الإحصاءات", "الاستخدام", "التنفّس", "الإعدادات"]]) {
      let header: Awaited<ReturnType<typeof heading>> | undefined;
      for (const label of pair) {
        await press(page, label);
        await expect(
          page.getByRole("heading", { name: label, level: 1, exact: true }),
        ).toBeVisible();
        await check(page);
        expect.soft(await frames(page, ".sidebar button")).toEqual(rail);
        const position = await heading();
        if (header) expect.soft(position).toEqual(header);
        header = position;
      }
    }
    const card = ".settings .segments button,.settings select,.page-header";
    const initial = await frames(page, card);
    for (const label of ["فاتح", "داكن", "النظام"]) {
      await press(page, label);
      await check(page);
      expect.soft(await frames(page, card)).toEqual(initial);
    }
    const settingsHeading = await heading();
    await press(page, "المساعدة");
    expect(await heading()).toEqual(settingsHeading);
    await expect(page.getByRole("heading", { name: "اختصارات لوحة المفاتيح" })).toBeVisible();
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
    await page.clock.fastForward(4_000);
    await expect(page.getByRole("button", { name: "إيقاف مؤقت" })).toBeVisible();
    await check(page);
    await page.keyboard.press("Escape");
    await expect(page.getByRole("radio").first()).toBeVisible();
  });
}

test("Arabic setup keeps Back at the top right as the key and microphone change", async ({
  page,
}) => {
  await page.setViewportSize({ width: 760, height: 580 });
  await arabic(page, "unknown");
  await enlargeText(page);
  await press(page, "لنبدأ");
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
  await expect(page.getByRole("button", { name: "اختبار الميكروفون" })).toBeEnabled();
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
  await expect(page.getByRole("button", { name: "اختبار الميكروفون" })).toBeEnabled();
  await check(page);
  expect.soft(await frames(page, anchors)).toEqual(ready);
  await back.click();
  await expect(page.getByRole("heading", { name: "الاتصال بـ OpenAI" })).toBeFocused();
  await expect(next).toBeEnabled();
  await next.click();
  await expect(microphone).toHaveValue("usb");
});

test("Arabic setup selects open conversation locally before choosing a scenario", async ({
  page,
}) => {
  await page.setViewportSize({ width: 760, height: 580 });
  await arabic(page, "prompt");
  await enlargeText(page);
  await press(page, "لنبدأ");
  await enterKey(page);
  await press(page, "اتصل");
  await press(page, "السماح باستخدام الميكروفون");
  const scenario = page.getByRole("radio", { name: "تغيير موعد" });
  await expect(page.getByRole("button", { name: "ابدأ" })).toBeEnabled();
  await expect(page.getByRole("radio", { name: "محادثة مفتوحة" })).toBeChecked();
  expect(await stored(page, "sceneShared")).toBeNull();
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

test("switching languages during setup updates key validation", async ({ page }) => {
  await openDesktop(page, { firstRun: true, micAccess: "prompt" });
  await press(page, "Get started");
  await press(page, "العربية");
  await expect(page.getByRole("combobox")).toHaveCount(0);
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
  await expect(page.getByRole("button", { name: "السماح باستخدام الميكروفون" })).toBeEnabled();
});
