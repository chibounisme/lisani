import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { openDesktop, press } from "./desktop";
import { command, enlargeText, stored } from "./features";
import { enterKey } from "./onboarding";

function picker(page: Page, name = "App language") {
  return page.getByRole("combobox", { name, exact: true });
}

async function direction(page: Page, language: "en" | "ar") {
  await expect(page.locator("html")).toHaveAttribute("lang", language);
  await expect(page.locator("html")).toHaveAttribute("dir", language === "ar" ? "rtl" : "ltr");
  await expect.poll(() => stored(page, "nativeLanguage")).toBe(language);
}

async function positions(page: Page) {
  return page
    .locator(".page-header, .settings, .onboarding button, select[name=appLanguage]")
    .evaluateAll((nodes) =>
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

test("only English and Arabic are offered, and language changes preserve the draft, theme and partner", async ({
  page,
}) => {
  await page.setViewportSize({ width: 760, height: 580 });
  await openDesktop(page, { mac: true });
  await enlargeText(page);
  const draft = "Ask about project A-42 في الاجتماع";
  await page.getByRole("textbox").fill(draft);
  await press(page, "Settings");
  await press(page, "Dark");
  await press(page, "Conversation");
  await page.getByLabel("Partner language").selectOption("French");
  await press(page, "General");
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
  await press(page, "المحادثة");
  await expect(page.getByLabel("لغة المحاور")).toHaveValue("French");
  await expect(page.getByLabel("لغة المحاور").locator("option:checked")).toHaveText("الفرنسية");
  await layout(page);
  await press(page, "المزوّدون");
  await layout(page);
  await press(page, "اليوم");
  await expect(page.getByLabel("ماذا تريد أن تقول؟")).toHaveValue(draft);
  await expect(page.getByRole("textbox")).toHaveCSS("direction", "ltr");
  await command(page, "shortcuts");
  await expect(page.getByRole("heading", { name: "اختصارات لوحة المفاتيح" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("textbox")).toHaveValue(draft);
  expect(await stored(page, "conversationStarts")).toBeNull();
  expect(await stored(page, "micStarts")).toBeNull();
  await page.reload();
  await direction(page, "ar");
  await page.setViewportSize({ width: 1136, height: 782 });
  await expect(page.getByRole("heading", { name: "ماذا تريد أن تقول؟" })).toBeVisible();
  await expect(page.getByRole("textbox")).toHaveCSS("direction", "rtl");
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
  const picker = page.locator(".welcome-language");
  const initial = await picker.boundingBox();
  expect(initial?.x).toBeGreaterThan(380);
  expect(initial?.y).toBeLessThan(80);
  async function languages(active: "en" | "ar") {
    await expect(english).toHaveAttribute("aria-pressed", String(active === "en"));
    await expect(arabic).toHaveAttribute("aria-pressed", String(active === "ar"));
    await expect(english).toBeInViewport({ ratio: 1 });
    await expect(arabic).toBeInViewport({ ratio: 1 });
    const frame = await picker.boundingBox();
    expect(frame?.y).toEqual(initial?.y);
    expect(active === "en" ? frame?.x : 760 - (frame?.x ?? 0) - (frame?.width ?? 0)).toEqual(
      initial?.x,
    );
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
  await page.getByRole("textbox", { name: "الاسم" }).fill("Noor نور");
  await languages("ar");
  expect((await arabic.boundingBox())?.x).toBeLessThan((await english.boundingBox())?.x ?? 0);
  await page.getByLabel("النوع الاجتماعي").selectOption("undisclosed");
  await press(page, "متابعة");
  await expect(page.getByLabel("مفتاح OpenAI API", { exact: true })).toHaveAttribute(
    "type",
    "password",
  );
  await expect(page.getByRole("button", { name: "متابعة" })).toBeDisabled();
  await languages("ar");
  await enterKey(page);
  await press(page, "متابعة");
  await page.evaluate(() => sessionStorage.setItem("checkFails", "yes"));
  await press(page, "اختبار الميكروفون");
  await expect(page.getByRole("alert")).toHaveText("رُفض إذن استخدام الميكروفون.");
  await page.evaluate(() => sessionStorage.removeItem("checkFails"));
  await press(page, "اختبار الميكروفون");
  await expect(page.getByRole("heading", { name: "مكالمتك الأولى يا Noor نور" })).toBeVisible();
  await languages("ar");
  await expect(page.locator("h1 bdi")).toHaveCSS("direction", "ltr");
  await expect(page.getByRole("combobox")).toHaveAccessibleName("الميكروفون");
  await expect(page.getByRole("button", { name: "بدء المكالمة" })).toBeEnabled();
  await expect(page.getByRole("button", { name: "تم", exact: true })).toHaveCount(0);
  await accessible(page);
  await press(page, "إنهاء الإعداد");
  await expect(page.getByRole("button", { name: "ابدأ التدريب" })).toBeVisible();
  for (const key of ["sceneShared", "micStarts", "conversationStarts"])
    expect(await stored(page, key)).toBeNull();
  await page.reload();
  await direction(page, "ar");
  await expect(page.getByRole("heading", { name: "ماذا تريد أن تقول؟" })).toBeVisible();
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

test("Quick breath remains usable offline in Arabic and Escape stops it", async ({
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
  await press(page, "اليوم");
  await expect(page.getByRole("heading", { name: "أنت غير متصل بالإنترنت" })).toBeVisible();
  await press(page, "استراحة تنفّس");
  await expect(page.getByRole("radio", { name: "شهيق 4 ث · زفير 4 ث" })).toBeChecked();
  await press(page, "ابدأ");
  await expect(page.getByRole("timer", { name: "يبدأ بعد" })).toHaveText("4");
  await page.clock.fastForward(4_000);
  await press(page, "إيقاف مؤقت");
  await expect(page.getByRole("timer", { name: "الوقت المتبقي", exact: true })).toHaveText("1:00");
  await press(page, "استئناف");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "استراحة تنفّس" })).toBeVisible();
  await expect(page.getByRole("timer")).toHaveCount(0);
  expect(await stored(page, "micStarts")).toBeNull();
});

test("two sessions sharing a profile follow the app language without replacing a draft", async ({
  page,
  context,
}) => {
  await openDesktop(page);
  const draft = "أريد مناقشة المشروع A-42";
  await page.getByRole("textbox").fill(draft);
  const other = await context.newPage();
  await openDesktop(other);
  await press(other, "Settings");
  await picker(other).selectOption("ar");
  await direction(page, "ar");
  await expect(page.getByRole("textbox")).toHaveValue(draft);
  await expect(page.getByRole("textbox")).toHaveCSS("direction", "rtl");
  await command(page, "settings");
  await picker(page, "لغة التطبيق").selectOption("en");
  await direction(other, "en");
  await expect(picker(other)).toHaveValue("en");
  await other.close();
});
