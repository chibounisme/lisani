import { expect, type Locator, type Page, test } from "@playwright/test";
import { begin, openArabicRehearsal, openRehearsal, ready, reply } from "./conversation";
import { openDesktop, press } from "./desktop";
import { enlargeText, stored } from "./features";

async function bottomControl(button: Locator) {
  await expect(button).toBeInViewport({ ratio: 1 });
  const box = await button.boundingBox();
  if (!box) throw Error("Missing call control");
  const gap = await button.evaluate((el) => innerHeight - el.getBoundingClientRect().bottom);
  expect(gap).toBeGreaterThanOrEqual(16);
  expect(gap).toBeLessThanOrEqual(40);
  expect(box.width).toBeGreaterThanOrEqual(40);
  expect(box.height).toBeGreaterThanOrEqual(40);
  await expect(button).toHaveAccessibleName(/.+/);
  return box;
}

test("a legacy hold preference uses hands-free audio and advertises the mute shortcut", async ({
  page,
}) => {
  await ready(page, { mode: "hold", speed: 0.8, difficulty: "challenging" }, { mac: true });
  await begin(page);
  await expect(page.getByRole("meter")).toBeVisible();
  expect(JSON.parse((await stored(page, "conversationSetup")) ?? "null")).toMatchObject({
    live: true,
    speed: 1,
    difficulty: "everyday",
  });
  const mic = page.locator(".record-button");
  await expect(mic).toHaveAttribute("aria-keyshortcuts", "Meta+Enter");
  await mic.click();
  await expect(mic).toHaveAttribute("title", "Unmute · ⌘ Return");
  await page.keyboard.press("Meta+Enter");
  await expect(page.getByRole("meter")).toBeVisible();
  expect(await stored(page, "finished")).toBeNull();
  await reply(page);
});

test("the mic stays at the bottom through mute, unmute and live replies", async ({ page }) => {
  await ready(page);
  await begin(page);
  const mic = page.locator(".record-button");
  await expect(page.getByRole("meter")).toBeVisible();
  const position = await bottomControl(mic);
  await mic.press("Enter");
  await expect(mic).toBeFocused();
  await expect(mic).toHaveAccessibleName("Unmute");
  await expect(mic.locator(".lucide-mic")).toBeVisible();
  expect(await bottomControl(mic)).toEqual(position);
  await mic.press("Enter");
  await expect(page.getByRole("meter")).toBeVisible();
  await expect(mic).toHaveAccessibleName("Mute");
  expect(await bottomControl(mic)).toEqual(position);
  await reply(page);
  expect(await bottomControl(mic)).toEqual(position);
  await page.keyboard.press("Escape");
  await expect(mic).toHaveAccessibleName("Unmute");
  expect(await bottomControl(mic)).toEqual(position);
  expect(await stored(page, "conversationReplies")).toBe("2");
});

test("a long prompt and input warning leave the bottom controls in reach", async ({ page }) => {
  await page.setViewportSize({ width: 760, height: 580 });
  await ready(page, {}, { mac: true });
  await enlargeText(page);
  await page.evaluate(() => {
    sessionStorage.setItem("conversationText", "Does Tuesday work for you? ".repeat(40));
    sessionStorage.setItem("signal", "clip");
  });
  await press(page, "Start");
  const mic = page.locator(".record-button");
  await expect(page.getByRole("meter")).toBeVisible();
  await expect(page.getByText(/Input too loud/)).toBeInViewport({ ratio: 1 });
  const box = await bottomControl(mic);
  await page.keyboard.press("Escape");
  await expect(mic).toHaveAccessibleName("Unmute");
  expect(await bottomControl(mic)).toEqual(box);
  expect(await stored(page, "conversationReplies")).toBe("1");
});

async function centeredControls(page: Page) {
  const row = page.locator(".call-controls");
  const offset = await row.getByRole("button").evaluateAll((buttons) => {
    const boxes = buttons.map((button) => button.getBoundingClientRect());
    const left = Math.min(...boxes.map((box) => box.left));
    const right = Math.max(...boxes.map((box) => box.right));
    return (left + right - innerWidth) / 2;
  });
  expect(Math.abs(offset)).toBeLessThan(1);
}

for (const language of ["en", "ar"]) {
  for (const theme of ["light", "dark"] as const) {
    test(`Mac call controls keep the same order and positions in ${language}, ${theme}`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: 760, height: 580 });
      await page.emulateMedia({ colorScheme: theme });
      await page.addInitScript((appLanguage) => {
        sessionStorage.setItem("openaiSaved", "yes");
        localStorage.setItem(
          "lisani.preferences.v1",
          JSON.stringify({ appLanguage, partner: { provider: "openai", mode: "manual" } }),
        );
      }, language);
      await openDesktop(page, { mac: true });
      const ar = language === "ar";
      await (ar ? openArabicRehearsal(page) : openRehearsal(page));
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
      await expect(page.locator("html")).toHaveAttribute("dir", ar ? "rtl" : "ltr");
      await page.evaluate(() => sessionStorage.setItem("conversationDelay", "opening"));
      await press(page, ar ? "ابدأ" : "Start");
      const row = page.locator(".call-controls");
      const mic = row.locator(".record-button");
      const button = (name: string) => row.getByRole("button", { name, exact: true });
      const phone = button(ar ? "إنهاء المكالمة" : "End call");
      const action = row.getByRole("button").first();
      await expect(action).toHaveAccessibleName(ar ? "إعدادات المكالمة" : "Call settings");
      const controls = [action, button(ar ? "تشغيل الكاميرا" : "Turn on camera"), mic, phone];
      const session = page.locator(".session");
      const subtle = await session.evaluate((el) => {
        const sample = document.createElement("span");
        sample.style.color = "var(--color-paper)";
        el.append(sample);
        const color = getComputedStyle(sample).color;
        sample.remove();
        return color;
      });
      async function layout(waiting = false) {
        await expect(session).toHaveCSS("background-image", "none");
        await expect(session).toHaveCSS("background-color", subtle);
        await expect(row.getByRole("button")).toHaveCount(4);
        await centeredControls(page);
        const boxes = await Promise.all(
          controls.map(async (control) => {
            await expect(control).toBeEnabled({
              enabled: !waiting || control === phone || control === mic,
            });
            return bottomControl(control);
          }),
        );
        expect(new Set(boxes.map((box) => box.y)).size).toBe(1);
        let right = 0;
        for (const box of boxes) {
          expect(box.x).toBeGreaterThan(right);
          right = box.x + box.width;
        }
        return boxes;
      }
      await expect(page.getByText(ar ? "في انتظار الرد…" : "Waiting for a reply…")).toBeVisible();
      const positions = await layout(true);
      await expect.poll(() => stored(page, "conversationState")).toBe("waiting");
      await page.evaluate(() => window.dispatchEvent(new Event("conversation-continue")));
      await expect(page.getByText(ar ? "المحاور يتحدث" : "Speaking")).toBeVisible();
      expect(await layout(true)).toEqual(positions);
      await expect(page.getByRole("meter")).toBeVisible();
      await expect(mic).toHaveAccessibleName(ar ? "كتم الصوت" : "Mute");
      expect(await layout()).toEqual(positions);
      await mic.click();
      await expect(mic).toHaveAccessibleName(ar ? "إلغاء الكتم" : "Unmute");
      expect(await layout()).toEqual(positions);
      await mic.click();
      await reply(page);
      expect(await layout()).toEqual(positions);
    });
  }
}

for (const dir of ["ltr", "rtl"]) {
  test(`the prompt, controls and waveform share one center in ${dir}`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.setViewportSize({ width: 760, height: 580 });
    await ready(page, {}, { mac: true });
    await enlargeText(page);
    await page.evaluate((direction) => {
      document.documentElement.dir = direction;
      sessionStorage.setItem("deviceName", "Studio microphone — ".repeat(16));
      sessionStorage.setItem("conversationText", "صباح الخميس مناسب لي. Is ten o’clock available?");
    }, dir);
    await press(page, "Start");
    await expect(page.getByRole("heading", { name: /صباح/ })).toBeVisible();
    const source = page.getByRole("combobox", { name: "Microphone" });
    await source.selectOption("usb");
    await expect(page.locator(".input-source bdi")).toHaveText(/Studio microphone/);
    await expect(page.locator(".input-source bdi")).toHaveCSS("text-overflow", "ellipsis");
    const record = page.locator(".record-button");
    const readyBox = await bottomControl(record);
    await centeredControls(page);
    await expect(record).toHaveAccessibleName("Unmute");
    await record.click();
    await expect(page.getByRole("meter")).toBeVisible();
    for (const control of [
      page.getByRole("heading"),
      page.locator(".call-controls"),
      source,
      page.locator(".signal-bars"),
    ]) {
      await expect(control).toBeInViewport({ ratio: 1 });
      const box = await control.boundingBox();
      if (!box) throw Error("Missing recording control");
      expect(Math.abs(box.x + box.width / 2 - 380)).toBeLessThan(1);
    }
    await centeredControls(page);
    await expect(page.locator(".camera-button")).toBeEnabled();
    expect(await bottomControl(record)).toEqual(readyBox);
    await expect(page.getByRole("meter")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(record).toHaveAccessibleName("Unmute");
    expect(await stored(page, "conversationReplies")).toBe("1");
  });
}
test("choosing a microphone mutes the current take until unmuted on the new input", async ({
  page,
}) => {
  await page.clock.install();
  await ready(page);
  await begin(page);
  await expect(page.getByRole("meter")).toBeVisible();
  const readyAt = await page.evaluate(() => Date.now());
  await page.clock.pauseAt(readyAt + 300);
  await page.clock.runFor(200);
  await page.evaluate(() => sessionStorage.setItem("signal", "silent"));
  await page.clock.runFor(300);
  await expect(page.getByText(/Sending in/)).toHaveCount(0);
  const input = page.getByRole("combobox", { name: "Microphone", exact: true });
  await input.selectOption("usb");
  await expect(input).toHaveValue("usb");
  await expect(page.getByRole("button", { name: "Unmute" })).toBeEnabled();
  await page.clock.runFor(4500);
  await expect(page.getByText(/Sending in/)).toHaveCount(0);
  await expect(page.getByRole("meter")).toHaveCount(0);
  expect(await stored(page, "conversationReplies")).toBe("1");
  expect(await stored(page, "finished")).toBeNull();
  await page.evaluate(() => sessionStorage.removeItem("signal"));
  await press(page, "Unmute");
  await expect(page.locator(".input-source bdi")).toHaveText("USB microphone");
  await expect(page.getByRole("meter")).toBeVisible();
  expect(await stored(page, "micStarts")).toBe("2");
});
