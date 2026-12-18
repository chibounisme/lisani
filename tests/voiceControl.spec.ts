import { expect, type Page, test } from "@playwright/test";
import type { Turn } from "../src/ui/turn";
import { ready, begin as startConversation } from "./conversation";
import { type Options, press } from "./desktop";
import { stored } from "./features";

async function begin(
  page: Page,
  mode: Turn["mode"],
  { text, ...options }: Options & { text?: boolean } = {},
) {
  const now = Date.now();
  await page.clock.install({ time: now });
  await ready(page, { mode, patience: 3, openai: text ? "gpt-6-luna" : undefined }, options);
  await page.clock.pauseAt(now + 10_000);
  await startConversation(page);
}

async function silence(page: Page) {
  await expect(page.getByRole("meter")).toBeVisible();
  await page.evaluate(() => sessionStorage.setItem("signal", "silent"));
  await page.clock.runFor(100);
}

async function sentOnce(page: Page) {
  await expect(page.getByRole("heading", { name: /Thursday/ })).toBeVisible();
  expect(await stored(page, "conversationReplies")).toBe("2");
  expect(await stored(page, "conversationTurn")).toBe(JSON.stringify({ kind: "audio", id: 1 }));
}

test("natural conversation waits through a pause, then sends once", async ({ page }) => {
  await begin(page, "natural");
  await press(page, "Start speaking");
  await silence(page);
  await expect(page.getByText("Sending in 3 s")).toBeVisible();
  await page.clock.runFor(2700);
  expect(await stored(page, "conversationReplies")).toBe("1");
  await page.clock.runFor(500);
  await sentOnce(page);
});

test("repeated silent frames cannot finish a natural turn when the microphone stalls", async ({
  page,
}) => {
  await begin(page, "natural");
  await press(page, "Start speaking");
  await silence(page);
  await page.clock.runFor(1000);
  await page.evaluate(() => sessionStorage.setItem("stalledAt", String(performance.now())));
  await page.clock.runFor(2200);
  expect(await stored(page, "finished")).toBeNull();
  expect(await stored(page, "conversationReplies")).toBe("1");
  await expect(page.getByText(/Sending in/)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Send reply" })).toBeEnabled();
  await press(page, "Send reply");
  await sentOnce(page);
});

test("losing focus during startup disarms automatic sending for this take", async ({ page }) => {
  await begin(page, "natural", { delayed: "opening" });
  await press(page, "Start speaking");
  await expect(page.getByRole("button", { name: "Connecting…" })).toBeVisible();
  await page.evaluate(() => {
    window.dispatchEvent(new Event("blur"));
    window.dispatchEvent(new Event("focus"));
    window.dispatchEvent(new Event("allow-opening"));
  });
  await silence(page);
  await page.clock.runFor(4000);
  expect(await stored(page, "conversationReplies")).toBe("1");
  await expect(page.getByText(/Sending in/)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Send reply" })).toBeEnabled();
  await press(page, "Send reply");
  await sentOnce(page);
});

test("Keep talking prevents a late countdown from submitting or blocking cancellation", async ({
  page,
}) => {
  await page.setViewportSize({ width: 760, height: 580 });
  await begin(page, "natural");
  await press(page, "Start speaking");
  await silence(page);
  await page.clock.runFor(2500);
  await expect(page.getByRole("button", { name: "Keep talking" })).toBeInViewport({ ratio: 1 });
  await press(page, "Keep talking");
  await expect(page.getByRole("button", { name: "Send reply" })).toBeFocused();
  await page.clock.runFor(3500);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Start speaking" })).toBeEnabled();
  expect(await stored(page, "finished")).toBeNull();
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

test("natural turns stop for transcript review before sharing words", async ({ page }) => {
  await begin(page, "natural", { text: true });
  await press(page, "Start speaking");
  await silence(page);
  await expect(page.getByText("Review in 3 s")).toBeVisible();
  await page.clock.runFor(3300);
  await expect(page.getByRole("heading", { name: "Check your words" })).toBeVisible();
  expect(await stored(page, "conversationReplies")).toBe("1");
});

test("releasing a held turn opens transcript review before sending", async ({ page }) => {
  await begin(page, "hold", { text: true, mac: false });
  await expect(page.getByText(/Release to review/)).toBeVisible();
  await page.keyboard.down("Control");
  await page.keyboard.down("Enter");
  await expect(page.getByRole("meter")).toBeVisible();
  await page.keyboard.up("Enter");
  await page.keyboard.up("Control");
  await expect(page.getByRole("heading", { name: "Check your words" })).toBeVisible();
  expect(await stored(page, "conversationReplies")).toBe("1");
});

test("a pending microphone start can be cancelled before permission returns", async ({ page }) => {
  await begin(page, "natural", { delayed: "opening" });
  await press(page, "Start speaking");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Start speaking" })).toBeEnabled();
  expect(await stored(page, "canceled")).toBe("yes");
  await page.evaluate(() => window.dispatchEvent(new Event("allow-opening")));
  await expect(page.getByRole("meter")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Start speaking" })).toBeEnabled();
  expect(await stored(page, "finished")).toBeNull();
  expect(await stored(page, "conversationReplies")).toBe("1");
});

test("a hidden window cannot send at the end of a countdown", async ({ page }) => {
  await begin(page, "natural");
  await press(page, "Start speaking");
  await silence(page);
  await page.clock.runFor(2600);
  await page.evaluate(() => {
    Object.defineProperty(document, "hidden", { value: true, configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
    Reflect.deleteProperty(document, "hidden");
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await page.clock.runFor(1000);
  await expect(page.getByText(/Sending in/)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Send reply" })).toBeEnabled();
  expect(await stored(page, "conversationReplies")).toBe("1");
  await page.keyboard.press("Escape");
  await press(page, "Start speaking");
  await page.evaluate(() => sessionStorage.removeItem("signal"));
  await page.clock.runFor(100);
  await silence(page);
  await page.clock.runFor(3200);
  await sentOnce(page);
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
