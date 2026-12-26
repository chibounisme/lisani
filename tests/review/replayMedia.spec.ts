import { readFileSync } from "node:fs";
import { expect, type Page, test } from "@playwright/test";
import { blankCall, type Chunk } from "../../src/records/call";
import { outline } from "../../src/records/summary";
import { replay } from "../../src/replay/messages";
import { messages } from "../../src/replay/playback/messages";
import { messages as practice } from "../../src/replay/retry/messages";
import { openDesktop, press } from "../support/desktop";
import { enlargeText } from "../support/features";
import { requests, yourTurn } from "../support/sessions";

async function archived(page: Page, language: "ar" | "en") {
  await page.setViewportSize({ width: 620, height: 580 });
  await page.clock.install();
  await page.addInitScript((appLanguage) => {
    localStorage.setItem("lisani.preferences.v1", JSON.stringify({ appLanguage }));
  }, language);
  await openDesktop(page);
  await enlargeText(page);
  const call = blankCall({ title: "Meeting", scene: { situation: "A meeting", listener: "Maya" } });
  call.durationMs = 10000;
  call.status = "complete";
  call.video = true;
  call.turns = [
    { id: "one", speaker: "you", text: "I can do Tuesday.", startMs: 1000, endMs: 2500 },
    { id: "two", speaker: "you", text: "What about Thursday?", startMs: 6000, endMs: 7900 },
  ];
  call.takes = [
    { track: "retry-a", startMs: 6000, endMs: 7900, durationMs: 800, createdMs: 1 },
    { track: "retry-b", startMs: 1000, endMs: 2500, durationMs: 1400, createdMs: 2 },
    { track: "retry-c", startMs: 1000, endMs: 2500, durationMs: 4200, createdMs: 3 },
  ];
  const { id } = call;
  await page.evaluate((args) => window.archiveNative("archive_create", args), {
    id,
    meta: call,
    summary: outline(call),
  });
  const data = readFileSync("src-tauri/src/camera/gray.jpg", "base64");
  const chunks: Chunk[] = [
    { track: "you", atMs: 0, durationMs: 10000, data: Buffer.alloc(320000).toString("base64") },
    ...call.takes.map(({ track, durationMs }) => ({
      track,
      atMs: 0,
      durationMs,
      data: Buffer.alloc(durationMs * 32).toString("base64"),
    })),
    ...Array.from({ length: 8 }, (_, i) => ({
      track: "camera" as const,
      atMs: 1000 + 200 * i,
      durationMs: 0,
      data,
    })),
  ];
  await page.evaluate((args) => window.archiveNative("archive_append", args), { id, chunks });
  await page.locator(".nav-progress").click();
  await page.locator(".library-open").click();
  await expect(page.locator(".conversation-timeline")).toBeVisible();
  return page.locator(".replay-bar");
}

async function checkControls(page: Page) {
  const sizes = await page.locator(".replay-bar").evaluate((bar) => {
    const rect = (selector: string) => bar.querySelector(selector)?.getBoundingClientRect();
    const button = rect(".main-play"),
      range = rect("input");
    return {
      overflows: bar.scrollWidth > bar.clientWidth + 1,
      button: button?.width,
      range: range?.width ?? 0,
      bottom: bar.getBoundingClientRect().bottom <= window.innerHeight + 1,
    };
  });
  expect(sizes).toMatchObject({ overflows: false, button: 34, bottom: true });
  expect(sizes.range).toBeGreaterThan(50);
}

for (const language of ["en", "ar"] as const) {
  const copy = replay[language],
    media = messages[language];
  test(`${language} inspects consecutive saved frames across read windows without sending video`, async ({
    page,
  }) => {
    const bar = await archived(page, language);
    await press(page, media.firstVideo);
    const slider = bar.getByRole("slider", { name: copy.seek });
    await expect(slider).toHaveValue("1000");
    const inspect = bar.getByRole("button", { name: media.enlarge });
    await inspect.click();
    const viewer = page.getByRole("dialog", { name: copy.camera });
    await expect(viewer.getByRole("img")).toBeVisible();
    const previous = viewer.getByRole("button", { name: media.previous });
    const next = viewer.getByRole("button", { name: media.next });
    await expect(previous).toBeDisabled();
    for (let i = 1; i <= 7; i++) {
      await next.click();
      await expect(viewer.locator("time")).toHaveAttribute("data-frame", String(1000 + 200 * i));
    }
    await expect(next).toBeDisabled();
    for (let i = 0; i < 4; i++) await previous.click();
    await expect(viewer.locator("time")).toHaveAttribute("data-frame", "1600");
    await expect(viewer).not.toContainText(media.inReview);
    expect(await viewer.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
    await viewer.getByRole("button", { name: copy.play }).click();
    await page.clock.runFor(400);
    await viewer.getByRole("button", { name: copy.pause }).click();
    await expect(viewer.locator("time")).not.toHaveAttribute("data-frame", "1600");
    await page.keyboard.press("Escape");
    await expect(inspect).toBeFocused();
    expect(Number(await slider.inputValue())).toBeGreaterThan(1600);
    expect(await requests(page)).toEqual([]);
  });

  test(`${language} timeline shows the matching video during playback and scrubbing`, async ({
    page,
  }) => {
    const bar = await archived(page, language);
    const slider = bar.getByRole("slider", { name: copy.seek });
    const camera = bar.getByRole("img", { name: copy.camera });
    await expect(bar).toContainText(copy.noCamera);
    await expect(slider).toHaveCSS("direction", "ltr");
    await slider.press("ArrowRight");
    await expect(camera).toBeVisible();
    await checkControls(page);
    await press(page, copy.play);
    await page.clock.runFor(1900);
    await expect(camera).toHaveCount(0);
    await expect(bar).toContainText(copy.noCamera);
    await slider.press("Home");
    await slider.press("ArrowRight");
    await expect(camera).toBeVisible();
    await yourTurn(page);
    await expect(bar.locator(".replay-video")).toHaveCount(0);
    await expect(page.locator(".moment .replay-video")).toHaveCount(1);
  });

  test(`${language} a private take has its own duration, seek position and replay controls`, async ({
    page,
  }) => {
    const bar = await archived(page, language);
    await yourTurn(page);
    const label = practice[language].take("2");
    await press(page, label);
    const slider = bar.getByRole("slider", { name: media.seekTake });
    await expect(bar).toContainText(media.privateTake("2"));
    await expect(slider).toHaveAttribute("max", "4200");
    await expect(bar.locator("time").last()).toHaveText("0:04.2");
    await expect(bar.getByRole("button", { name: copy.mark })).toHaveCount(0);
    await expect(page.locator(".replay-video, .play-line i")).toHaveCount(0);
    await checkControls(page);
    await press(page, media.pauseTake);
    await slider.press("Home");
    await slider.press("ArrowRight");
    await slider.press("Shift+ArrowRight");
    await expect(slider).toHaveValue("1100");
    await expect(bar.locator("time").first()).toHaveText("0:01.1");
    await press(page, media.playTake);
    await page.clock.runFor(450);
    await press(page, media.pauseTake);
    expect(Number(await slider.inputValue())).toBeGreaterThan(1350);
    await expect(bar.getByRole("button", { name: copy.mark })).toHaveCount(0);
    await press(page, media.back);
    const original = bar.getByRole("slider", { name: copy.seek, exact: true });
    await expect(original).toHaveValue("1000");
    await expect(original).toHaveAttribute("max", "10000");
    await expect(bar.getByRole("button", { name: copy.mark })).toBeVisible();
    await press(page, label);
    await press(page, copy.back);
    await expect(original).toHaveValue("1000");
    await expect(bar.getByRole("img", { name: copy.camera })).toBeVisible();
    expect(await requests(page)).toEqual([]);
  });
}
