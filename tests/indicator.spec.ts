import { expect, type Page, test } from "@playwright/test";

async function openIndicator(page: Page) {
  await page.setViewportSize({ width: 354, height: 84 });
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
        words: "Meet at the bookshop.",
      }),
    );
  });
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Recording" })).toBeVisible();
}

async function update(page: Page, levels: number[], words: string) {
  await page.evaluate((state) => sessionStorage.setItem("frame", JSON.stringify(state)), {
    phase: "recording",
    levels,
    words,
  });
}

test("live words and the microphone trace update together in the small indicator", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference", colorScheme: "dark" });
  await openIndicator(page);
  const trace = page.locator(".indicator-levels");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(page.getByText("Meet at the bookshop.")).toBeInViewport({ ratio: 1 });
  await expect(trace).toBeInViewport({ ratio: 1 });
  const path = trace.locator("path");
  const before = await path.getAttribute("d");
  await update(page, [0.4, 0.8, 0.6], "Meet at the bookshop.");
  await expect.poll(() => path.getAttribute("d")).not.toBe(before);
  await page.emulateMedia({ colorScheme: "light" });
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await page.evaluate(() => {
    document.documentElement.dir = "rtl";
  });
  await update(
    page,
    [0.5],
    "في المكتبة عند المدخل بعد المحطة يوم الثلاثاء في الساعة 12 مع فريق الكتاب",
  );
  const caption = page.locator("p[dir=auto]");
  await expect(caption).toContainText("12");
  await expect(caption).toHaveCSS("direction", "rtl");
  expect(
    await caption.evaluate((el) => el.scrollHeight - el.scrollTop - el.clientHeight),
  ).toBeLessThan(1);
  await expect(trace).toBeInViewport({ ratio: 1 });
  for (const name of ["Stop", "Cancel"]) {
    await expect(page.getByRole("button", { name })).toBeInViewport({ ratio: 1 });
  }
  expect(await page.evaluate(() => sessionStorage.getItem("unexpected"))).toBeNull();
});

test("reduced motion keeps a steady accessible peak beside the latest words", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openIndicator(page);
  const meter = page.getByRole("meter", { name: "Recent microphone peak" });
  await expect(meter).toBeInViewport({ ratio: 1 });
  await expect(meter).toHaveJSProperty("value", 0.25);
  await expect(page.locator(".indicator-levels")).toBeHidden();
  await expect(page.getByText("Meet at the bookshop.")).toBeVisible();
  await update(page, [0, 0, 0], "");
  await expect(meter).toHaveJSProperty("value", 0);
  await expect(page.getByText("Meet at the bookshop.")).toHaveCount(0);
  await expect(page.locator("[aria-live]")).toHaveText("Recording");
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await expect(page.locator(".indicator-levels")).toBeVisible();
  await expect(meter).toHaveCount(1);
});

test("explicit appearance and larger labels fit the private indicator", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await openIndicator(page);
  const fontSize = () =>
    page
      .locator(".indicator-readout p")
      .evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
  const original = await fontSize();
  await page.evaluate(() => {
    const frame = JSON.parse(sessionStorage.getItem("frame") ?? "{}");
    frame.appearance = { theme: "dark", largeText: true };
    frame.words = "Confirm the new time for Thursday. ".repeat(3);
    sessionStorage.setItem("frame", JSON.stringify(frame));
  });
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  expect(await fontSize()).toBeGreaterThan(original);
  await expect(page.locator(".indicator-readout p")).toBeInViewport({ ratio: 1 });
  for (const name of ["Stop", "Cancel"]) {
    const button = page.getByRole("button", { name });
    await expect(button).toBeInViewport({ ratio: 1 });
    await button.click();
    await expect(page.locator("header")).toBeInViewport({ ratio: 1 });
  }
});

test("a clipping warning leaves the recording controls and draft in view", async ({ page }) => {
  await openIndicator(page);
  await expect(page.getByText("Input too loud")).toHaveCount(0);
  await page.evaluate(() => {
    const frame = JSON.parse(sessionStorage.getItem("frame") ?? "{}");
    frame.appearance = { theme: "dark", largeText: true };
    frame.clipping = true;
    sessionStorage.setItem("frame", JSON.stringify(frame));
  });
  await expect(page.getByText("Input too loud")).toBeInViewport({ ratio: 1, timeout: 1800 });
  for (const text of ["Recording", "Meet at the bookshop.", "Stop"]) {
    await expect(page.getByText(text, { exact: true })).toBeInViewport({ ratio: 1 });
  }
  await expect(page.getByRole("button", { name: "Cancel" })).toBeInViewport({ ratio: 1 });
  await update(page, [1], "Meet at the bookshop.");
  await expect(page.getByText("Input too loud")).toHaveCount(0);
});

test("the bar reflects the actual writing mode until Stop", async ({ page }) => {
  await openIndicator(page);
  for (const [writing, label] of [
    ["live", "Live"],
    ["final", "On stop"],
    ["off", "Preview"],
  ] as const) {
    await page.evaluate((writing) => {
      const frame = JSON.parse(sessionStorage.getItem("frame") ?? "{}");
      sessionStorage.setItem("frame", JSON.stringify({ ...frame, writing }));
    }, writing);
    await expect(page.getByRole("status")).toHaveText(label, { timeout: 1250 });
    await expect(page.getByRole("status")).toBeInViewport({ ratio: 1 });
  }
  await page.getByRole("button", { name: "Stop" }).click();
  await expect(page.getByRole("status")).toBeEmpty();
  await expect(page.getByText("Transcribing…")).toBeVisible();
});

test("Stop removes the words and signal while Cancel remains available", async ({ page }) => {
  await openIndicator(page);
  await page.getByRole("button", { name: "Stop" }).click();
  await expect(page.getByRole("heading", { name: "Finishing" })).toBeVisible();
  await update(page, [1], "Late words");
  await expect(page.locator("p[dir=auto], .indicator-levels, meter")).toHaveCount(0);
  expect(await page.evaluate(() => sessionStorage.getItem("action"))).toBe("stop");
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByRole("heading", { name: "Cancelling" })).toBeVisible();
  await expect(page.getByText("Stopping…")).toBeVisible();
  expect(await page.evaluate(() => sessionStorage.getItem("action"))).toBe("cancel");
});
