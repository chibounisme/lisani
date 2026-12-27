import { expect, test } from "@playwright/test";
import { begin, hangUp, openRehearsal, ready, reply, signalReply } from "../support/conversation";
import { openDesktop, press } from "../support/desktop";
import { command, enlargeText, stored } from "../support/features";

import { latest, list, requests, set, settle, yourTurn } from "../support/sessions";

test("a single Start opens a hands-free call with both speakers and no prep steps", async ({
  page,
}) => {
  await ready(page, { mode: "hold", speed: 0.8, difficulty: "challenging" });
  await expect(page.getByText(/Both voices, the transcript and any video stay/)).toBeVisible();
  expect(await stored(page, "conversationStarts")).toBeNull();
  await begin(page);
  await expect(page.getByRole("meter")).toBeVisible();
  expect(await stored(page, "micStarts")).toBe("1");
  expect(JSON.parse((await stored(page, "sceneShared")) ?? "null")).toHaveProperty("listener");
  expect(JSON.parse((await stored(page, "conversationSetup")) ?? "null")).toMatchObject({
    live: true,
    speed: 1,
    difficulty: "everyday",
    voice: "marin",
    model: "gpt-live-1.2",
  });
  await expect(page.getByRole("textbox")).toHaveCount(0);
  await expect(page.getByText(/^(Recording|Speaking|Listening|Let me finish)$/)).toHaveCount(0);
  await expect(page.getByRole("group", { name: "Call controls" }).getByRole("button")).toHaveCount(
    3,
  );
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Unmute" })).toBeEnabled();
  await reply(page);
  await expect(page.getByRole("group", { name: "You", exact: true })).toContainText("checkout");
  await expect(page.getByRole("group", { name: "Partner", exact: true })).toContainText("Thursday");
  await hangUp(page);
  await settle(page);
  await yourTurn(page);
  await expect(page.getByRole("button", { name: "Correct transcript" })).toBeVisible();
  await press(page, "Conversation");
  await press(page, "Back to history");
  await expect(page.locator(".library-open")).toHaveCount(1);
});

test("Live keeps languages spoken during a call despite legacy settings", async ({ page }) => {
  await ready(page, { language: "Arabic" });
  await begin(page);
  expect(JSON.parse((await stored(page, "conversationSetup")) ?? "null")).toMatchObject({
    language: "English",
  });
  const words = "نحب نبدّل الموعد، jeudi à 10h please.";
  await set(page, "finalReading", words);
  await reply(page);
  await expect(page.locator(".live-caption p").last()).toHaveText(words);
  await hangUp(page);
  expect((await settle(page)).language).toBe("Mixed");
  expect((await requests(page))[0]?.turns[1]?.text).toBe(words);
  await yourTurn(page);
  await expect(page.locator(".moment-source .quotation")).toHaveText(words);
});

test("denied microphone access leaves retry available without offering a typed answer", async ({
  page,
}) => {
  await ready(page);
  await begin(page);
  await expect(page.getByRole("meter")).toBeVisible();
  await press(page, "Mute");
  await page.evaluate(() => sessionStorage.setItem("micDenied", "yes"));
  await press(page, "Unmute");
  await expect(page.getByRole("alert")).toContainText(/microphone/);
  await expect(page.getByRole("button", { name: "Type a reply" })).toHaveCount(0);
  await expect(page.getByRole("textbox")).toHaveCount(0);
  expect(await stored(page, "conversationReplies")).toBe("1");
  await page.evaluate(() => sessionStorage.setItem("granted", "yes"));
  await reply(page);
  await expect(page.locator(".live-caption p").last()).toContainText("checkout");
});

test("stopping a streamed reply ignores delayed output in the next call", async ({ page }) => {
  await ready(page);
  await set(page, "conversationDelay", "speech");
  await press(page, "Start");
  await expect(page.getByRole("meter")).toBeVisible();
  await expect.poll(() => stored(page, "conversationState")).toBe("waiting");
  await hangUp(page);
  await openRehearsal(page);
  await page.evaluate(() => sessionStorage.removeItem("conversationDelay"));
  await set(page, "conversationText", "Can you meet at four?");
  await press(page, "Start");
  const caption = page.locator(".live-caption p").first();
  await expect(caption).toHaveText("Can you meet at four?");
  await page.evaluate(() => window.dispatchEvent(new Event("conversation-continue")));
  await page.clock.runFor(900);
  await expect(caption).toHaveText("Can you meet at four?");
  expect(await stored(page, "conversationStarts")).toBe("2");
});

test("a failed opening never triggers another paid call", async ({ page }) => {
  await ready(page, { openai: "gpt-realtime-2.1" });
  await set(page, "conversationFailure", "opening");
  await press(page, "Start");
  await expect.poll(() => stored(page, "conversationState")).toBe("ended");
  await page.clock.runFor(5000);
  expect(JSON.parse((await stored(page, "conversationSetup")) ?? "null")).toMatchObject({
    model: "gpt-live-1.2",
  });
  expect(await stored(page, "conversationStarts")).toBe("1");
  expect(await requests(page)).toHaveLength(0);
  expect(await stored(page, "studio")).toBe("idle");
});

for (const failure of ["reply", "drop"]) {
  test(`a lost connection preserves earlier turns locally (${failure})`, async ({ page }) => {
    await ready(page);
    await begin(page);
    await page.clock.runFor(700);
    await reply(page);
    if (failure === "reply") {
      await set(page, "conversationFailure", "reply");
      await signalReply(page);
    } else await page.evaluate(() => window.dispatchEvent(new Event("drop-live")));
    await expect(page.locator(".review-access [role=status]")).toHaveText("Incomplete recording");
    await expect(page.getByRole("button", { name: /^(Mute|Unmute)$/ })).toHaveCount(0);
    expect(await list(page)).toHaveLength(1);
    expect((await latest(page)).status).toBe("partial");
    expect(await requests(page)).toHaveLength(0);
    await press(page, "Play conversation");
    await expect(page.getByRole("button", { name: "Pause playback" })).toBeVisible();
    expect(await stored(page, "conversationStarts")).toBe("1");
  });
}

test("missing credentials never trigger an implicit paid call", async ({ page }) => {
  await page.setViewportSize({ width: 760, height: 580 });
  await openDesktop(page);
  await enlargeText(page);
  await openRehearsal(page);
  await press(page, "Start");
  const setup = page.getByRole("dialog", { name: "Ask your manager for more time" });
  await expect(page.getByRole("dialog", { name: "Connect to OpenAI" })).toBeVisible();
  await expect(page.getByRole("textbox")).toHaveCount(0);
  await expect(page.getByRole("switch")).toHaveCount(0);
  const start = page.getByRole("button", { name: "Start", exact: true });
  await expect(start).toHaveCount(0);
  expect(await stored(page, "provider_status")).toBeNull();
  await press(page, "Connect");
  await expect(start).toBeEnabled();
  await expect(setup.getByRole("button", { name: "Disconnect" })).toHaveCount(0);
  await expect(setup.getByRole("button", { name: "Manage" })).toBeVisible();
  await expect(setup.getByText("Key saved", { exact: true })).toBeVisible();
  await expect(setup.getByText("GPT-Live 1.2", { exact: true })).toBeVisible();
  expect(await stored(page, "micStarts")).toBeNull();
  expect(await setup.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  await command(page, "quit");
  await expect(page.getByRole("dialog", { name: "Quit Lisani?" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(setup).toBeVisible();
  expect(await stored(page, "conversationStarts")).toBeNull();
  expect(await stored(page, "sceneShared")).toBeNull();
  await begin(page);
  await expect(page.getByRole("meter")).toBeVisible();
  expect(await stored(page, "conversationStarts")).toBe("1");
});

test("a canceled system permission request never opens the camera", async ({ page }) => {
  await ready(page);
  await begin(page);
  await page.evaluate(() => {
    const bridge = Reflect.get(window, "__TAURI_INTERNALS__");
    const invoke = bridge.invoke.bind(bridge);
    bridge.invoke = async (cmd: string, args: Record<string, unknown>) => {
      if (cmd === "request_camera_permission") {
        sessionStorage.setItem("permission", "pending");
        await new Promise((grant) =>
          window.addEventListener("allow-camera", grant, { once: true }),
        );
        return "granted";
      }
      if (cmd === "camera_access" && args.confirmed) sessionStorage.setItem(cmd, "yes");
      return invoke(cmd, args);
    };
  });
  await expect(page.getByRole("meter")).toBeVisible();
  await press(page, "Turn on camera");
  await expect.poll(() => stored(page, "permission")).toBe("pending");
  await press(page, "Turn off camera");
  await page.evaluate(() => window.dispatchEvent(new Event("allow-camera")));
  await page.clock.runFor(500);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.locator(".camera-button")).toHaveAccessibleName("Turn on camera");
  expect(await stored(page, "camera_access")).toBeNull();
  await expect(page.getByRole("button", { name: "Mute", exact: true })).toBeEnabled();
  expect(await stored(page, "micStarts")).toBe("1");
});
