import type { Page } from "@playwright/test";

// Sample the drawn lines and exclude the translucent halo.
export function waveFrame(page: Page) {
  return page.locator(".breath-wave canvas").evaluate((canvas) => {
    if (!(canvas instanceof HTMLCanvasElement)) throw new Error("Missing canvas");
    const { width, height } = canvas;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Missing wave context");
    const pixels = ctx.getImageData(0, 0, width, height).data;
    let radius = 0;
    let samples = 0;
    let color = 0;
    for (let y = 0; y < height; y += 4) {
      for (let x = 0; x < width; x += 4) {
        const i = 4 * (y * width + x);
        if ((pixels[i + 3] ?? 0) < 48) continue;
        radius += Math.hypot(x - width / 2, y - height / 2);
        color += pixels[i] ?? 0;
        samples++;
      }
    }
    if (!samples) throw new Error("Empty wave");
    return { radius: radius / samples / width, samples, color };
  });
}

export async function cover(page: Page, hidden: boolean) {
  await page.evaluate((covered) => {
    if (covered) Object.defineProperty(document, "hidden", { value: true, configurable: true });
    else Reflect.deleteProperty(document, "hidden");
    document.dispatchEvent(new Event("visibilitychange"));
  }, hidden);
}
