import { expect, type Page, test } from "@playwright/test";

const size = { width: 160, height: 36 };

async function openIndicator(page: Page) {
  await page.setViewportSize(size);
  await page.addInitScript(() => {
    Object.defineProperty(window, "isTauri", { value: true });
    Object.defineProperty(window, "__LISANI_MAC__", { value: true });
    const currentWebview = { label: "indicator" };
    Object.defineProperty(window, "__TAURI_INTERNALS__", {
      value: {
        metadata: { currentWebview, currentWindow: currentWebview },
        async invoke(command: string, args: { cancel: boolean }) {
          if (command === "indicator_state") {
            return JSON.parse(sessionStorage.getItem("frame") ?? "null");
          }
          if (command === "indicator_stop") {
            if (sessionStorage.getItem("reject")) throw "Unavailable";
            sessionStorage.setItem("action", args.cancel ? "cancel" : "stop");
            return;
          }
          sessionStorage.setItem("unexpected", command);
          throw "Unavailable";
        },
      },
    });
    sessionStorage.setItem(
      "frame",
      JSON.stringify({
        phase: "recording",
        levels: [0, 0.25, 0.1],
        writing: "live",
        clipping: false,
      }),
    );
  });
  await page.goto("/");
  await expect(page.getByRole("status")).toHaveText("Recording. Live insertion");
}

async function update(page: Page, patch: Record<string, unknown>) {
  await page.evaluate((changes) => {
    const frame = JSON.parse(sessionStorage.getItem("frame") ?? "{}");
    sessionStorage.setItem("frame", JSON.stringify({ ...frame, ...changes }));
  }, patch);
}

test("the pill shows the microphone signal without displaying text while recording", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference", colorScheme: "dark" });
  await openIndicator(page);
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  const trace = page.locator(".signal-bars");
  await expect(trace).toBeInViewport({ ratio: 1 });
  const center = trace.locator("span").nth(8);
  await expect(trace.locator("span")).toHaveCount(17);
  await update(page, { levels: [0.4, 0.8, 1] });
  await expect(center).toHaveCSS("height", "24px");
  await update(page, { levels: [0, 0, 0] });
  await expect(center).toHaveCSS("height", "3px");
  await expect(page.getByRole("main")).toHaveText("Recording. Live insertion");
  await expect(page.getByRole("status")).toHaveClass("visually-hidden");
  await page.emulateMedia({ colorScheme: "light" });
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  expect(await page.evaluate(() => sessionStorage.getItem("unexpected"))).toBeNull();
});

test("reduced motion replaces the waveform with a level meter", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openIndicator(page);
  const meter = page.getByRole("meter", { name: "Signal strength" });
  await expect(meter).toBeInViewport({ ratio: 1 });
  await expect(meter).toHaveJSProperty("value", 0.25);
  await expect(page.locator(".signal-bars")).toBeHidden();
  await update(page, { levels: [] });
  await expect(meter).toHaveJSProperty("value", 0);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await expect(page.locator(".signal-bars")).toBeVisible();
  await expect(meter).toHaveCount(1);
});

test("unavailable insertion and clipping leave the waveform and both controls usable", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await openIndicator(page);
  await page.evaluate(() => {
    document.documentElement.dir = "rtl";
  });
  await update(page, { appearance: { theme: "dark", largeText: true }, writing: "off" });
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  const status = page.getByRole("status");
  await expect(status).toHaveText("Recording. No insertion");
  await expect(page.getByTitle("Recording. No insertion")).toBeInViewport({ ratio: 1 });
  await update(page, { clipping: true });
  await expect(status).toHaveText("Recording. No insertion. Input too loud");
  await expect(page.locator(".signal-bars")).toBeInViewport({ ratio: 1 });
  for (const name of ["Stop dictation", "Cancel dictation"]) {
    const button = page.getByRole("button", { name });
    await expect(button).toBeInViewport({ ratio: 1 });
    await expect(button).toBeEnabled();
    const bounds = await button.boundingBox();
    expect(bounds?.width).toBeGreaterThanOrEqual(26);
    expect(bounds?.height).toBeGreaterThanOrEqual(26);
  }
  await update(page, { writing: "final", clipping: false });
  await expect(status).toHaveText("Recording. Insert on stop");
  expect(
    await page.evaluate(() => ({
      width: document.documentElement.scrollWidth,
      height: document.documentElement.scrollHeight,
    })),
  ).toEqual(size);
});

test("Stop removes the signal immediately and Cancel remains available", async ({ page }) => {
  await openIndicator(page);
  const stop = page.getByRole("button", { name: "Stop dictation" });
  const cancel = page.getByRole("button", { name: "Cancel dictation" });
  await stop.click();
  await expect(page.getByRole("status")).toHaveText("Finishing");
  await update(page, { levels: [1] });
  await expect(page.locator(".signal-bars, meter")).toHaveCount(0);
  await expect(stop).toBeDisabled();
  expect(await page.evaluate(() => sessionStorage.getItem("action"))).toBe("stop");
  await cancel.click();
  await expect(page.getByRole("status")).toHaveText("Cancelling");
  await expect(cancel).toBeDisabled();
  expect(await page.evaluate(() => sessionStorage.getItem("action"))).toBe("cancel");
});

test("opening can be cancelled and a refused action points to the system control", async ({
  page,
}) => {
  await openIndicator(page);
  await update(page, { phase: "opening" });
  await expect(page.getByRole("status")).toHaveText("Starting");
  await expect(page.getByRole("button", { name: "Stop dictation" })).toBeDisabled();
  const cancel = page.getByRole("button", { name: "Cancel dictation" });
  await page.evaluate(() => sessionStorage.setItem("reject", "yes"));
  await cancel.click();
  await expect(page.getByRole("alert")).toHaveText("Use menu bar");
  await expect(cancel).toBeEnabled();
  await page.evaluate(() => sessionStorage.removeItem("reject"));
  await cancel.click();
  await expect(page.getByRole("status")).toHaveText("Cancelling");
  await expect(page.getByRole("alert")).toHaveCount(0);
});
