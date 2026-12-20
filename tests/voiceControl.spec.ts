import { expect, type Page, test } from "@playwright/test";
import type { Turn } from "../src/ui/turn";
import { hangUp, ready, begin as startConversation } from "./conversation";
import { type Options, press } from "./desktop";
import { stored } from "./features";

async function begin(page: Page, mode: Turn["mode"], options: Options = {}) {
  await page.clock.install();
  if (mode === "natural") {
    // Use the local peer's audio clock so playback advances with Playwright's clock.
    await page.addInitScript(() => {
      Object.defineProperty(window, "AudioContext", {
        value: undefined,
        writable: true,
        configurable: true,
      });
    });
  }
  await ready(page, { mode }, options);
  await startConversation(page);
  if (mode === "natural") {
    await expect.poll(() => stored(page, "micStarts")).toBe("1");
    if (options.delayed !== "opening") await expect(page.getByRole("meter")).toBeVisible();
  } else await expect(page.getByRole("button", { name: "Start speaking" })).toBeEnabled();
  const readyAt = await page.evaluate(() => Date.now());
  await page.clock.pauseAt(readyAt + (mode === "natural" ? 300 : 10_000));
}

async function silence(page: Page) {
  await expect(page.getByRole("meter")).toBeVisible();
  await page.evaluate(() => sessionStorage.setItem("signal", "silent"));
  await page.clock.runFor(100);
}

async function sentOnce(page: Page) {
  await page.clock.resume();
  await expect(page.getByRole("heading", { name: /Thursday/ })).toBeVisible();
  expect(await stored(page, "conversationReplies")).toBe("2");
  expect(await stored(page, "conversationTurn")).toBe(JSON.stringify({ kind: "audio", id: 1 }));
}

async function muted(page: Page) {
  await expect(page.getByRole("button", { name: "Unmute microphone" })).toBeEnabled();
  await expect(page.getByRole("meter")).toHaveCount(0);
  await expect(page.getByText(/Sending in/)).toHaveCount(0);
  expect(await stored(page, "finished")).toBeNull();
  expect(await stored(page, "conversationReplies")).toBe("1");
}

test("only a partner reply advances a live turn, even after long silence", async ({ page }) => {
  await begin(page, "natural");
  await silence(page);
  await page.clock.runFor(12_000);
  await expect(page.getByText(/Sending in/)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Keep talking" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Send reply" })).toHaveCount(0);
  await expect(page.getByRole("meter")).toBeVisible();
  expect(await stored(page, "finished")).toBeNull();
  expect(await stored(page, "micStarts")).toBe("1");
  expect(await stored(page, "conversationReplies")).toBe("1");
  await page.clock.resume();
  await page.evaluate(() => window.dispatchEvent(new Event("live-model-reply")));
  await expect(page.getByRole("heading", { name: /Thursday/ })).toBeVisible();
  await expect(page.getByRole("meter")).toBeVisible();
  expect(await stored(page, "finished")).toBe("true");
  expect(await stored(page, "micStarts")).toBe("2");
  expect(await stored(page, "conversationReplies")).toBe("1");
});

test("repeated silent frames cannot finish a natural turn when the microphone stalls", async ({
  page,
}) => {
  await begin(page, "natural");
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
  await press(page, "Unmute microphone");
  await page.clock.runFor(200);
  await expect(page.getByRole("meter")).toBeVisible();
  expect(await stored(page, "micStarts")).toBe("2");
});

test("losing focus during startup mutes the late capture until explicit unmute", async ({
  page,
}) => {
  await begin(page, "natural", { delayed: "opening" });
  await page.evaluate(() => {
    window.dispatchEvent(new Event("blur"));
    window.dispatchEvent(new Event("focus"));
    window.dispatchEvent(new Event("allow-opening"));
  });
  await page.clock.runFor(4000);
  await muted(page);
  await press(page, "Unmute microphone");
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
  await begin(page, "natural");
  await silence(page);
  await page.clock.runFor(3500);
  await expect(page.getByRole("meter")).toBeVisible();
  await page.keyboard.press("Escape");
  await muted(page);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog", { name: "Hang up?" })).toBeVisible();
  await press(page, "Cancel");
  await muted(page);
  await page.clock.resume();
  await hangUp(page);
  await expect(page.getByRole("button", { name: "Review scene" })).toBeVisible();
  expect(await stored(page, "conversationReplies")).toBe("1");
});

test("Take your time waits for Send reply after fifteen seconds of silence", async ({ page }) => {
  await begin(page, "manual");
  await press(page, "Start speaking");
  await silence(page);
  await page.clock.runFor(15_000);
  expect(await stored(page, "conversationReplies")).toBe("1");
  await press(page, "Send reply");
  await sentOnce(page);
});

for (const modifier of ["Control", "Meta"]) {
  test(`holding ${modifier} and Enter sends once on release`, async ({ page }) => {
    await begin(page, "hold", { mac: modifier === "Meta" });
    await page.keyboard.down(modifier);
    await page.keyboard.down("Enter");
    await expect(page.getByRole("meter")).toBeVisible();
    await page.keyboard.down("Enter");
    expect(await stored(page, "conversationReplies")).toBe("1");
    await page.keyboard.up(modifier);
    await page.keyboard.up("Enter");
    await sentOnce(page);
  });
}

test("releasing the shortcut before the microphone opens discards the late capture", async ({
  page,
}) => {
  await begin(page, "hold", { mac: false, delayed: "opening" });
  await page.keyboard.press("Control+Enter");
  await expect(page.getByRole("button", { name: "Start speaking" })).toBeEnabled();
  await press(page, "Start speaking");
  await expect(page.getByRole("button", { name: "Connecting…" })).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new Event("allow-opening")));
  await expect(page.getByRole("meter")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Start speaking" })).toBeEnabled();
  expect(await stored(page, "finished")).toBeNull();
  expect(await stored(page, "conversationReplies")).toBe("1");
});

test("a shortcut release delivered before start cancels only its own take", async ({ page }) => {
  await begin(page, "hold", { mac: false });
  await page.evaluate(() => {
    const bridge = Reflect.get(window, "__TAURI_INTERNALS__");
    const invoke = bridge.invoke.bind(bridge);
    let first = true;
    bridge.invoke = async (command: string, args: unknown) => {
      if (first && command === "start_recording") {
        first = false;
        await new Promise((resolve) =>
          window.addEventListener("start-late", resolve, { once: true }),
        );
      }
      return invoke(command, args);
    };
  });
  await page.keyboard.press("Control+Enter");
  await expect(page.getByRole("button", { name: "Discarding…" })).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new Event("start-late")));
  await expect(page.getByRole("button", { name: "Start speaking" })).toBeEnabled();
  await press(page, "Start speaking");
  await expect(page.getByRole("meter")).toBeVisible();
  await page.keyboard.press("Escape");
  expect(await stored(page, "conversationReplies")).toBe("1");
});

test("losing focus during a hold discards the recording before key release", async ({ page }) => {
  await begin(page, "hold", { mac: true });
  await page.keyboard.down("Meta");
  await page.keyboard.down("Enter");
  await expect(page.getByRole("meter")).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new Event("blur")));
  await page.keyboard.up("Enter");
  await page.keyboard.up("Meta");
  await expect(page.getByRole("button", { name: "Start speaking" })).toBeEnabled();
  expect(await stored(page, "finished")).toBeNull();
  expect(await stored(page, "conversationReplies")).toBe("1");
});

test("a pending microphone start can be cancelled before permission returns", async ({ page }) => {
  await begin(page, "natural", { delayed: "opening" });
  await page.keyboard.press("Escape");
  await muted(page);
  expect(await stored(page, "canceled")).toBe("yes");
  await page.evaluate(() => window.dispatchEvent(new Event("allow-opening")));
  await muted(page);
});

test("a hidden window mutes live audio and returning keeps it muted", async ({ page }) => {
  await begin(page, "natural");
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

test("the two-minute limit never submits a partial reply", async ({ page }) => {
  await begin(page, "manual");
  await press(page, "Start speaking");
  await expect(page.getByRole("meter")).toBeVisible();
  await page.clock.fastForward(121_000);
  await expect(page.getByRole("alert")).toContainText("Nothing was sent");
  expect(await stored(page, "finished")).toBeNull();
  expect(await stored(page, "conversationReplies")).toBe("1");
});
