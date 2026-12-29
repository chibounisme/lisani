import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { openDesktop, press } from "../support/desktop";
import { command, enlargeText, stored } from "../support/features";
import { enterKey } from "../support/onboarding";

function picker(page: Page, name = "App language") {
  return page.getByRole("combobox", { name, exact: true });
}

async function direction(page: Page, language: "en" | "ar") {
  await expect(page).toHaveTitle(language === "ar" ? "لساني" : "Lisani");
  await expect(page.locator("html")).toHaveAttribute("lang", language);
  await expect(page.locator("html")).toHaveAttribute("dir", language === "ar" ? "rtl" : "ltr");
  await expect.poll(() => stored(page, "nativeLanguage")).toBe(language);
}

async function positions(page: Page) {
  return page.locator(".page-header, .settings select, .onboarding button").evaluateAll((nodes) =>
    nodes.map((node) => {
      const { top, height } = node.getBoundingClientRect();
      return { top, height };
    }),
  );
}

async function layout(page: Page) {
  const clipped = await page
    .locator("main, aside, button, fieldset, .surface, .intro-body")
    .evaluateAll((nodes) =>
      nodes.filter((node) => node.scrollWidth > node.clientWidth + 1).map((node) => node.className),
    );
  expect(clipped).toEqual([]);
}

async function accessible(page: Page) {
  await layout(page);
  const { violations } = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  expect(violations.flatMap(({ id, nodes }) => nodes.map((node) => [id, node.target]))).toEqual([]);
}

test("English and Arabic share scenario, appearance and call settings", async ({ page }) => {
  await page.setViewportSize({ width: 760, height: 580 });
  await openDesktop(page);
  await enlargeText(page);
  await page.getByRole("radio", { name: "Reschedule an appointment" }).check();
  await press(page, "Settings");
  await press(page, "Dark");
  const select = picker(page);
  await expect(select.getByRole("option")).toHaveText(["English", "العربية"]);
  await select.focus();
  const settings = await positions(page);
  await select.selectOption("ar");
  await direction(page, "ar");
  await expect(picker(page, "لغة التطبيق")).toBeFocused();
  expect.soft(await positions(page)).toEqual(settings);
  await expect(page.getByRole("heading", { name: "الإعدادات" })).toBeVisible();
  await expect(page.getByRole("button", { name: "داكن", pressed: true })).toBeVisible();
  expect((await page.locator("aside").boundingBox())?.x).toBeGreaterThan(500);
  await accessible(page);
  await expect(picker(page, "الصوت")).toHaveCount(0);
  await expect(page.getByRole("main")).not.toContainText("عند بدء المكالمة");
  await expect(picker(page, "الميكروفون الافتراضي")).toBeVisible();
  await expect(picker(page, "اللغة")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "اتصل", exact: true })).toBeVisible();
  await press(page, "التدريب");
  const selected = page.getByRole("radio", { name: "تغيير موعد" });
  await expect(selected).toBeChecked();
  await expect(selected).toHaveCSS("direction", "rtl");
  await command(page, "shortcuts");
  await expect(page.getByRole("heading", { name: "اختصارات لوحة المفاتيح" })).toBeFocused();
  await expect(page.getByRole("region", { name: "حول لساني" })).toBeVisible();
  await accessible(page);
  await page.keyboard.press("Escape");
  await expect(selected).toBeChecked();
  expect(await stored(page, "conversationStarts")).toBeNull();
  expect(await stored(page, "micStarts")).toBeNull();
  await page.reload();
  await direction(page, "ar");
  await page.setViewportSize({ width: 1136, height: 782 });
  await expect(page.getByRole("heading", { name: "على ماذا تودّ أن تتدرّب؟" })).toBeVisible();
  await expect(selected).toHaveCSS("direction", "rtl");
  await command(page, "settings");
  await expect(picker(page, "لغة التطبيق")).toBeVisible();
  const larger = await positions(page);
  await picker(page, "لغة التطبيق").selectOption("en");
  expect.soft(await positions(page)).toEqual(larger);
  await direction(page, "en");
  await expect(page.getByRole("heading", { name: "Settings" })).toBeVisible();
  await page.reload();
  await direction(page, "en");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
});

test("Arabic first launch requires a key and retries microphone setup without starting a call", async ({
  page,
}) => {
  await page.setViewportSize({ width: 760, height: 580 });
  await page.emulateMedia({ colorScheme: "light" });
  await openDesktop(page, { firstRun: true, micAccess: "unknown" });
  await enlargeText(page);
  const english = page.getByRole("button", { name: "English", exact: true });
  const arabic = page.getByRole("button", { name: "العربية", exact: true });
  const picker = page.locator(".onboarding .segments");
  const initial = await picker.boundingBox();
  async function languages(active: "en" | "ar") {
    await expect(english).toHaveAttribute("aria-pressed", String(active === "en"));
    await expect(arabic).toHaveAttribute("aria-pressed", String(active === "ar"));
    await expect(english).toBeInViewport({ ratio: 1 });
    await expect(arabic).toBeInViewport({ ratio: 1 });
    const frame = await picker.boundingBox();
    if (await page.locator(".welcome").count()) {
      expect((frame?.x ?? 0) + (frame?.width ?? 0) / 2).toBeCloseTo(380, 0);
      expect(frame?.height).toEqual(initial?.height);
    } else {
      expect(frame?.y).toBeLessThan(80);
      expect(frame?.x).toBeLessThan(380);
    }
  }
  await languages("en");
  await expect(page.getByRole("combobox")).toHaveCount(0);
  const welcome = await positions(page);
  await arabic.click();
  await direction(page, "ar");
  expect.soft(await positions(page)).toEqual(welcome);
  await languages("ar");
  await expect(page.getByRole("heading", { name: "أهلًا بك في لساني" })).toBeVisible();
  await accessible(page);
  await press(page, "لنبدأ");
  await expect(page.getByRole("heading", { name: "الاتصال بـ OpenAI" })).toBeFocused();
  await languages("ar");
  expect((await arabic.boundingBox())?.x).toBeLessThan((await english.boundingBox())?.x ?? 0);
  await expect(page.getByRole("combobox")).toHaveCount(0);
  await expect(page.getByLabel("مفتاح OpenAI API", { exact: true })).toHaveAttribute(
    "type",
    "password",
  );
  await expect(page.getByRole("button", { name: "اتصل" })).toBeDisabled();
  await languages("ar");
  await enterKey(page);
  await press(page, "اتصل");
  await page.evaluate(() => sessionStorage.setItem("checkFails", "yes"));
  await press(page, "اختبار الميكروفون");
  await expect(page.getByRole("alert")).toHaveText(
    "امنح لساني الإذن من إعدادات النظام ← الخصوصية والأمان ← الميكروفون، ثم حاول مجددًا.",
  );
  await page.evaluate(() => sessionStorage.removeItem("checkFails"));
  await expect(page.getByRole("heading", { name: "تحقّق من الميكروفون" })).toBeVisible();
  await languages("ar");
  await expect(page.locator("h1")).toHaveCSS("direction", "rtl");
  await expect(page.getByRole("combobox")).toHaveAccessibleName("الميكروفون");
  await expect(page.getByRole("button", { name: "اختبار الميكروفون" })).toBeEnabled();
  await expect(page.getByRole("textbox")).toHaveCount(0);
  await accessible(page);
  await press(page, "اختبار الميكروفون");
  await expect(page.getByRole("button", { name: "ابدأ" })).toBeEnabled();
  await expect(page.getByRole("radio", { name: "محادثة مفتوحة" })).toBeChecked();
  await expect(page.getByRole("radio")).toHaveCount(6);
  for (const key of ["sceneShared", "micStarts", "conversationStarts"])
    expect(await stored(page, key)).toBeNull();
  await page.reload();
  await direction(page, "ar");
  await expect(page.getByRole("heading", { name: "على ماذا تودّ أن تتدرّب؟" })).toBeVisible();
});

test("unsupported stored language falls back to English and a failed save can retry in Arabic", async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      "lisani.preferences.v1",
      JSON.stringify({ appLanguage: "fr", theme: "light" }),
    );
    const save = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key === "lisani.preferences.v1" && !sessionStorage.getItem("allowSave"))
        throw new DOMException("Storage full", "QuotaExceededError");
      save.call(this, key, value);
    };
  });
  await openDesktop(page);
  await direction(page, "en");
  await press(page, "Settings");
  await expect(picker(page)).toHaveValue("en");
  await picker(page).selectOption("ar");
  await direction(page, "ar");
  await expect(page.getByRole("alert")).toContainText("تعذّر حفظ إعداداتك");
  await page.evaluate(() => sessionStorage.setItem("allowSave", "yes"));
  await press(page, "إعادة محاولة الحفظ");
  await expect(page.getByRole("button", { name: "إعادة محاولة الحفظ" })).toHaveCount(0);
  expect(
    await page.evaluate(() => JSON.parse(localStorage.getItem("lisani.preferences.v1") ?? "{}")),
  ).toMatchObject({ appLanguage: "ar", theme: "light" });
});

test("Breathing remains usable offline in Arabic and Escape stops it", async ({
  page,
  context,
}) => {
  const time = Date.now();
  await page.clock.install({ time });
  await openDesktop(page);
  await page.clock.pauseAt(time + 10_000);
  await press(page, "Settings");
  await picker(page).selectOption("ar");
  await context.setOffline(true);
  await press(page, "التدريب");
  await expect(page.getByRole("heading", { name: "أنت غير متصل بالإنترنت" })).toBeVisible();
  await press(page, "التنفّس");
  await expect(page.getByRole("button", { name: "4 ث", pressed: true })).toBeVisible();
  await press(page, "ابدأ");
  await expect(page.getByRole("timer", { name: "يبدأ بعد" })).toHaveText("4");
  await page.clock.fastForward(4_000);
  await press(page, "إيقاف مؤقت");
  await expect(page.getByRole("timer", { name: "الوقت المتبقي", exact: true })).toHaveText("0:56");
  await press(page, "استئناف");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "التنفّس", exact: true })).toBeVisible();
  await expect(page.getByRole("timer")).toHaveCount(0);
  expect(await stored(page, "micStarts")).toBeNull();
});

test("two sessions sharing a profile follow the app language without replacing a selected scenario", async ({
  page,
  context,
}) => {
  await openDesktop(page);
  await page.getByRole("radio", { name: "Interview for a job" }).check();
  const selected = page.getByRole("radio", { name: "مقابلة عمل" });
  const other = await context.newPage();
  await openDesktop(other);
  await press(other, "Settings");
  await picker(other).selectOption("ar");
  await direction(page, "ar");
  await expect(selected).toBeChecked();
  await expect(selected).toHaveCSS("direction", "rtl");
  await command(page, "settings");
  await picker(page, "لغة التطبيق").selectOption("en");
  await direction(other, "en");
  await expect(picker(other)).toHaveValue("en");
  await other.close();
});
