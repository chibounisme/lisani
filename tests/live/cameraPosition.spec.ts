import { expect, type Locator, type Page, test } from "@playwright/test";
import { callMessages } from "../../src/i18n/conversation";
import { begin, hangUp, openRehearsal, ready } from "../support/conversation";
import { press } from "../support/desktop";
import { enlargeText, stored } from "../support/features";

async function box(node: Locator) {
  const bounds = await node.boundingBox();
  if (!bounds) throw new Error("Expected a visible call element");
  return bounds;
}

async function track(page: Page, side: boolean) {
  const area = await box(page.locator(".call-stage"));
  const preview = await box(page.locator(".camera-preview"));
  const turn = await box(page.locator(".turn"));
  const wide = turn.x - area.x > preview.width;
  const floor = side && wide ? turn.y + turn.height : area.y + area.height;
  return {
    preview,
    area,
    width: area.width - preview.width,
    height: floor - area.y - preview.height,
  };
}

async function position(page: Page, x: number, y: number, side = x === 0 || x === 1) {
  await expect
    .poll(async () => {
      const { area, preview, width, height } = await track(page, side);
      const left = area.x + x * width;
      const top = area.y + y * height;
      return Math.max(Math.abs(preview.x - left), Math.abs(preview.y - top));
    })
    .toBeLessThan(2);
}

async function drop(page: Page, x: number, y: number) {
  const { area, preview, width, height } = await track(page, true);
  const grab = { x: preview.width * 0.35, y: preview.height * 0.6 };
  await page.mouse.move(preview.x + grab.x, preview.y + grab.y);
  await page.mouse.down();
  const targetX = area.x + grab.x + x * width;
  const targetY = area.y + grab.y + y * height;
  await page.mouse.move(targetX, targetY, { steps: 6 });
  await position(page, x, y, true);
  await page.mouse.up();
}

async function unobstructed(page: Page) {
  const preview = page.locator(".camera-preview");
  await expect(preview).toBeInViewport({ ratio: 0.99 });
  const conflicts = await preview.evaluate((node) => {
    const rect = node.getBoundingClientRect();
    const items = document.querySelectorAll(".call-header, .live-caption, .turn");
    return Array.from(items).flatMap((other) => {
      const b = other.getBoundingClientRect();
      const overlaps =
        rect.left < b.right && rect.right > b.left && rect.top < b.bottom && rect.bottom > b.top;
      return overlaps ? [other.className] : [];
    });
  });
  expect(conflicts).toEqual([]);
  const heights = await page
    .locator(".live-caption p")
    .evaluateAll((lines) =>
      lines.map((line) => line.clientHeight / Number.parseFloat(getComputedStyle(line).lineHeight)),
    );
  expect(Math.min(...heights)).toBeGreaterThan(1.9);
}

test("a lower corner follows the window and the next call remembers only the position", async ({
  page,
}) => {
  await ready(page);
  await page.evaluate(() => sessionStorage.setItem("cameraAccess", "yes"));
  const preview = page.getByRole("img", { name: "Your camera preview" });
  const start = async () => {
    await begin(page);
    await expect(preview).toHaveCount(0);
    await press(page, "Turn on camera");
    await expect(preview).toBeVisible();
  };
  await start();
  await drop(page, 0, 1);
  for (const viewport of [
    { width: 760, height: 580 },
    { width: 1440, height: 900 },
  ]) {
    await page.setViewportSize(viewport);
    await position(page, 0, 1);
    await expect(preview).toBeInViewport({ ratio: 0.99 });
  }
  await hangUp(page);
  await expect(page.locator(".conversation-timeline")).toBeVisible();
  await openRehearsal(page);
  await start();
  await position(page, 0, 1);
  await hangUp(page);
  await expect(page.locator(".conversation-timeline")).toBeVisible();
});

for (const language of ["en", "ar"] as const) {
  test(`the camera follows the pointer and docks clear of live captions in ${language}`, async ({
    page,
  }) => {
    const messages = callMessages[language];
    const compact = language === "ar";
    if (compact) await page.setViewportSize({ width: 760, height: 580 });
    else await page.emulateMedia({ reducedMotion: "no-preference" });
    await ready(page, {}, {}, { appLanguage: language });
    if (compact) await enlargeText(page);
    const phrase = (
      compact ? "نجموا نتقابلوا نهار الخميس، بعد العشرة؟ " : "Can we meet on Thursday, after ten? "
    ).repeat(10);
    await page.evaluate(
      ({ text, wide }) => {
        sessionStorage.setItem("cameraAccess", "yes");
        sessionStorage.setItem("conversationText", text);
        const image = document.createElement("canvas");
        image.width = 640;
        image.height = wide ? 360 : 480;
        const ctx = image.getContext("2d");
        if (!ctx) throw new Error("Missing canvas");
        const frames = ["#17324d", "#66919b", "#ffac34", "#8c3451"].map((color) => {
          ctx.fillStyle = color;
          ctx.fillRect(0, 0, image.width, image.height);
          return image.toDataURL("image/jpeg").split(",")[1];
        });
        sessionStorage.setItem("liveFrames", JSON.stringify(frames));
      },
      { text: phrase, wide: !compact },
    );
    await press(page, compact ? "ابدأ" : "Start");
    await expect(page.getByRole("meter")).toBeVisible();
    const controls = page.locator(".call-controls");
    const before = await box(controls);
    await press(page, messages.cameraOn);
    const preview = page.getByRole("img", { name: messages.selfView });
    await expect(preview).toBeVisible();
    await page.evaluate((text) => {
      const detail = {
        type: "session.input_transcript.delta",
        event_id: "camera-line",
        delta: text,
        start_ms: 0,
        end_ms: 200,
      };
      window.dispatchEvent(new CustomEvent("live-delta", { detail }));
    }, phrase);
    await expect(page.locator(".live-caption p").last()).toContainText(phrase.trim());
    const canvas = await preview.elementHandle();
    const size = await box(preview);
    expect(size.width / size.height).toBeCloseTo(compact ? 4 / 3 : 16 / 9, 2);
    const color = () =>
      preview.evaluate(
        (el) => (el as HTMLCanvasElement).getContext("2d")?.getImageData(1, 1, 1, 1).data[0],
      );
    const initial = await color();
    expect(initial).toBeGreaterThan(0);
    await position(page, 1, 0);
    await unobstructed(page);
    const stage = await box(page.locator(".call-stage"));
    const options = compact ? "خيارات المكالمة" : "Call options";
    await press(page, options);
    await expect(page.getByRole("switch")).toHaveCount(2);
    expect(await box(page.locator(".call-stage"))).toEqual(stage);
    for (const [x, y, dockX, dockY] of [
      [0.05, 0.4, 0, 0.4],
      [0.35, 0.88, 0.35, 1],
      [0.98, 0.45, 1, 0.45],
      [1, 1, 1, 1],
      [0, 1, 0, 1],
      [0.6, 0.1, 0.6, 0],
    ] as const) {
      await drop(page, x, y);
      await position(page, dockX, dockY);
      await unobstructed(page);
      expect(await box(controls)).toEqual(before);
      expect(await preview.evaluate((el, previous) => el === previous, canvas)).toBe(true);
    }
    expect(await stored(page, "micStarts")).toBe("1");
    expect(await stored(page, "recordCamera")).toBe("true");
    await press(page, options);
    await unobstructed(page);
    await expect.poll(color).not.toBe(initial);
    await page.setViewportSize(
      compact ? { width: 1350, height: 870 } : { width: 760, height: 580 },
    );
    await position(page, 0.6, 0);
    await unobstructed(page);
    await press(page, messages.cameraOff);
    await expect(preview).toHaveCount(0);
    await press(page, messages.cameraOn);
    await expect(preview).toBeVisible();
    await position(page, 0.6, 0);
    const move = page.getByRole("button", { name: messages.movePreview });
    await move.click();
    await position(page, 1, 0.5);
    for (const [key, x, y] of [
      ["ArrowLeft", 0, 0.5],
      ["ArrowUp", 0.5, 0],
      ["ArrowRight", 1, 0.5],
      ["ArrowDown", 0.5, 1],
    ] as const) {
      await move.press(key);
      await position(page, x, y);
      await unobstructed(page);
    }
    const spot = await box(move);
    const area = await box(page.locator(".call-stage"));
    await page.mouse.move(spot.x + spot.width / 2, spot.y + spot.height / 2);
    await page.mouse.down();
    await page.mouse.move(area.x + area.width / 2, area.y + area.height / 2, { steps: 4 });
    await expect(page.locator(".camera-preview")).toHaveAttribute("data-dragging", "true");
    await page.keyboard.press("Escape");
    await page.mouse.up();
    await position(page, 0.5, 1);
    await expect.poll(() => stored(page, "recordCamera")).toBe("false");
    await expect(page.getByRole("meter")).toHaveCount(0);
    await press(page, compact ? "إلغاء الكتم" : "Unmute");
    await expect(preview).toBeInViewport();
    await position(page, 0.5, 1);
    await hangUp(page, language);
    await expect(page.locator(".conversation-timeline")).toBeVisible();
  });
}
