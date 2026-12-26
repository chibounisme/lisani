import { expect, type Page, test } from "@playwright/test";
import { hangUp, ready, signalReply, begin as startConversation } from "./conversation";
import { type Options, press } from "./desktop";
import { stored } from "./features";

async function begin(page: Page, options: Options = {}) {
  await page.clock.install();
  // Use the local peer's audio clock so playback advances with Playwright's clock.
  await page.addInitScript(() => {
    Object.defineProperty(window, "AudioContext", {
      value: undefined,
      writable: true,
      configurable: true,
    });
  });
  await ready(page, {}, options);
  await startConversation(page);
  await expect.poll(() => stored(page, "micStarts")).toBe("1");
  if (options.delayed !== "opening") await expect(page.getByRole("meter")).toBeVisible();
  const readyAt = await page.evaluate(() => Date.now());
  await page.clock.pauseAt(readyAt + 300);
}

async function silence(page: Page) {
  await expect(page.getByRole("meter")).toBeVisible();
  await page.evaluate(() => sessionStorage.setItem("signal", "silent"));
  await page.clock.runFor(100);
}

async function muted(page: Page) {
  await expect(page.getByRole("button", { name: "Unmute" })).toBeEnabled();
  await expect(page.getByRole("meter")).toHaveCount(0);
  await expect(page.getByText(/Sending in/)).toHaveCount(0);
  expect(await stored(page, "finished")).toBeNull();
  expect(await stored(page, "conversationReplies")).toBe("1");
}

test("only a partner reply advances a live turn, even after long silence", async ({ page }) => {
  await begin(page);
  await silence(page);
  await page.clock.runFor(12_000);
  await expect(page.getByText(/Sending in/)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Keep talking" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Send" })).toHaveCount(0);
  await expect(page.getByRole("meter")).toBeVisible();
  expect(await stored(page, "finished")).toBeNull();
  expect(await stored(page, "micStarts")).toBe("1");
  expect(await stored(page, "conversationReplies")).toBe("1");
  await page.clock.resume();
  await signalReply(page);
  await expect(page.getByRole("heading", { name: /Thursday/ })).toBeVisible();
  await expect(page.getByRole("meter")).toBeVisible();
  expect(await stored(page, "finished")).toBe("true");
  expect(await stored(page, "micStarts")).toBe("2");
  expect(await stored(page, "conversationReplies")).toBe("2");
});

test("repeated silent frames cannot finish a natural turn when the microphone stalls", async ({
  page,
}) => {
  await begin(page);
  await silence(page);
  await page.clock.runFor(1000);
  await expect(page.getByRole("meter")).toBeVisible();
  await page.evaluate(() => sessionStorage.setItem("stalledAt", String(performance.now())));
  await page.clock.runFor(2200);
  await muted(page);
  await page.evaluate(() => {
    sessionStorage.removeItem("stalledAt");
    sessionStorage.removeItem("signal");
  });
  await press(page, "Unmute");
  await page.clock.runFor(200);
  await expect(page.getByRole("meter")).toBeVisible();
  expect(await stored(page, "micStarts")).toBe("2");
});

test("losing focus during startup mutes the late capture until explicit unmute", async ({
  page,
}) => {
  await begin(page, { delayed: "opening" });
  await page.evaluate(() => {
    window.dispatchEvent(new Event("blur"));
    window.dispatchEvent(new Event("focus"));
    window.dispatchEvent(new Event("allow-opening"));
  });
  await page.clock.runFor(4000);
  await muted(page);
  await press(page, "Unmute");
  await expect.poll(() => stored(page, "micStarts")).toBe("2");
  await page.evaluate(() => window.dispatchEvent(new Event("allow-opening")));
  await page.clock.runFor(200);
  await expect(page.getByRole("meter")).toBeVisible();
  expect(await stored(page, "finished")).toBeNull();
});

test("Escape mutes a silent live turn before a second Escape offers to hang up", async ({
  page,
}) => {
  await page.setViewportSize({ width: 760, height: 580 });
  await begin(page);
  await silence(page);
  await page.clock.runFor(3500);
  await expect(page.getByRole("meter")).toBeVisible();
  await page.keyboard.press("Escape");
  await muted(page);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog", { name: "End this call?" })).toBeVisible();
  await press(page, "Cancel");
  await muted(page);
  await page.clock.resume();
  await hangUp(page);
  await expect(page.getByRole("button", { name: "Start" })).toBeVisible();
  expect(await stored(page, "conversationReplies")).toBe("1");
});

for (const modifier of ["Control", "Meta"]) {
  test(`holding ${modifier} and Enter toggles mute once and never sends on release`, async ({
    page,
  }) => {
    await begin(page, { mac: modifier === "Meta" });
    await page.keyboard.down(modifier);
    await page.keyboard.down("Enter");
    await muted(page);
    await page.keyboard.down("Enter");
    await page.keyboard.up(modifier);
    await page.keyboard.up("Enter");
    await muted(page);
    expect(await stored(page, "micStarts")).toBe("1");
    await page.keyboard.press(`${modifier}+Enter`);
    await expect(page.getByRole("meter")).toBeVisible();
    expect(await stored(page, "micStarts")).toBe("2");
  });
}

test("muting before the native start arrives cancels only that capture", async ({ page }) => {
  await begin(page);
  await press(page, "Mute");
  await muted(page);
  await page.evaluate(() => {
    const bridge = Reflect.get(window, "__TAURI_INTERNALS__");
    const invoke = bridge.invoke.bind(bridge);
    let first = true;
    bridge.invoke = async (command: string, args: unknown) => {
      if (first && command === "start_recording") {
        first = false;
        sessionStorage.setItem("delayedStart", "yes");
        await new Promise((resolve) =>
          window.addEventListener("start-late", resolve, { once: true }),
        );
      }
      return invoke(command, args);
    };
  });
  await press(page, "Unmute");
  await expect.poll(() => stored(page, "delayedStart")).toBe("yes");
  await press(page, "Mute");
  await muted(page);
  await press(page, "Unmute");
  expect(await stored(page, "micStarts")).toBe("1");
  await page.evaluate(() => window.dispatchEvent(new Event("start-late")));
  await expect(page.getByRole("meter")).toBeVisible();
  expect(await stored(page, "micStarts")).toBe("3");
  await page.keyboard.press("Escape");
  await muted(page);
});

test("losing focus while listening mutes until an explicit unmute", async ({ page }) => {
  await begin(page);
  await page.evaluate(() => {
    window.dispatchEvent(new Event("blur"));
    window.dispatchEvent(new Event("focus"));
  });
  await muted(page);
  expect(await stored(page, "canceled")).toBe("yes");
  expect(await stored(page, "micStarts")).toBe("1");
});

test("a pending microphone start can be cancelled before permission returns", async ({ page }) => {
  await begin(page, { delayed: "opening" });
  await page.keyboard.press("Escape");
  await muted(page);
  expect(await stored(page, "canceled")).toBe("yes");
  await page.evaluate(() => window.dispatchEvent(new Event("allow-opening")));
  await muted(page);
});

test("a hidden window mutes live audio and returning keeps it muted", async ({ page }) => {
  await begin(page);
  await silence(page);
  await page.clock.runFor(2600);
  await expect(page.getByRole("meter")).toBeVisible();
  await page.evaluate(() => {
    Object.defineProperty(document, "hidden", { value: true, configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
    Reflect.deleteProperty(document, "hidden");
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await page.clock.runFor(1000);
  await muted(page);
  await page.evaluate(() => sessionStorage.removeItem("signal"));
  await page.clock.runFor(3200);
  await muted(page);
  expect(await stored(page, "micStarts")).toBe("1");
});

test("the two-minute limit mutes without saving a partial answer", async ({ page }) => {
  test.slow();
  await begin(page);
  await page.clock.runFor(121_000);
  await expect(page.getByRole("alert")).toContainText("Microphone muted after two minutes");
  await muted(page);
  await press(page, "Unmute");
  await expect(page.getByRole("meter")).toBeVisible();
  await expect(page.getByRole("alert")).toHaveCount(0);
});
