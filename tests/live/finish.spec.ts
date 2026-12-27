import { expect, test } from "@playwright/test";
import { begin, hangUp, ready, reply, review } from "../support/conversation";
import { press } from "../support/desktop";
import { command, stored } from "../support/features";
import { latest, list, requests, set, settle } from "../support/sessions";

test("cancelling while the microphone opens discards an already saved greeting", async ({
  page,
}) => {
  await ready(page, {}, { delayed: "opening" });
  await press(page, "Start");
  await expect.poll(() => stored(page, "micStarts")).toBe("1");
  await page.clock.runFor(800);
  expect((await latest(page)).turns[0]?.speaker).toBe("partner");
  await press(page, "Cancel");
  await expect.poll(() => stored(page, "studio")).toBe("idle");
  await page.evaluate(() => window.dispatchEvent(new Event("allow-opening")));
  await page.clock.runFor(1500);
  expect(await list(page)).toEqual([]);
  expect(await requests(page)).toEqual([]);
  expect(await stored(page, "conversationEnds")).toBe("1");
  await expect(page.getByRole("button", { name: "Start", exact: true })).toBeEnabled();
});

test("one End call opens the timeline with both captions while review is pending", async ({
  page,
}) => {
  await ready(page);
  await begin(page);
  await page.clock.runFor(850);
  await reply(page);
  await page.clock.runFor(700);
  expect((await latest(page)).turns.some((t) => t.text.includes("checkout"))).toBe(true);
  await set(page, "reviewDelay");
  await hangUp(page);
  const timeline = page.getByRole("region", { name: "Conversation timeline" });
  await expect(timeline).toContainText("checkout");
  await expect(timeline).toContainText("Tuesday");
  await expect.poll(() => stored(page, "reviewState")).toBe("waiting");
  expect(await stored(page, "conversationEnds")).toBe("1");
  expect(await stored(page, "micStops")).toBe("1");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.evaluate(() => window.dispatchEvent(new Event("review-continue")));
  await settle(page);
  expect(await list(page)).toHaveLength(1);
  expect(await requests(page)).toHaveLength(1);
});

test("discarding a call removes the saved media before the automatic review", async ({ page }) => {
  await ready(page);
  await begin(page);
  await reply(page);
  await press(page, "Discard call");
  await expect(page.getByRole("dialog", { name: "Delete this call?" })).toBeVisible();
  await press(page, "Discard");
  await expect(page.getByRole("button", { name: "Start", exact: true })).toBeVisible();
  expect(await list(page)).toEqual([]);
  expect(await requests(page)).toEqual([]);
  expect(await stored(page, "conversationEnds")).toBe("1");
});

test("an unavailable local archive prevents a paid call and leaves practice usable", async ({
  page,
}) => {
  await ready(page, {}, { saveError: true });
  await press(page, "Start");
  await expect(page.getByRole("alert")).toBeVisible();
  expect(await stored(page, "conversationStarts")).toBeNull();
  expect(await stored(page, "micStarts")).toBeNull();
  await press(page, "Back to practice");
  await expect(page.getByRole("button", { name: "Start", exact: true })).toBeEnabled();
  expect(await list(page)).toEqual([]);
});

test("a failed connection cannot silently leave a scenario in History when cleanup fails", async ({
  page,
}) => {
  await ready(page);
  await set(page, "archiveFailure", "archive_remove");
  await page.evaluate(() => {
    const invoke = window.conversation;
    window.conversation = (command, args) =>
      command === "live_offer" ? Promise.reject("error.noReply") : invoke(command, args);
  });
  await press(page, "Start");
  await expect(page.getByRole("alert")).toContainText("Couldn’t delete this call");
  expect(await stored(page, "archive_remove")).toBe("1");
  expect((await latest(page)).turns).toEqual([]);
  await page.evaluate(() => sessionStorage.removeItem("archiveFailure"));
  await press(page, "Try deleting again");
  await expect(page.getByRole("button", { name: "Start", exact: true })).toBeEnabled();
  expect(await list(page)).toEqual([]);
  expect(await requests(page)).toEqual([]);
  expect(await stored(page, "conversationStarts")).toBe("1");
  expect(await stored(page, "micStarts")).toBeNull();
});

for (const failure of ["archive_update", "archive_append", "clear_session"]) {
  test(`retrying ${failure} preserves one call and starts only one review`, async ({ page }) => {
    await ready(page);
    await begin(page);
    await page.clock.runFor(1200);
    await reply(page);
    if (failure === "clear_session") await set(page, "refuseClear");
    else await set(page, "archiveFailure", failure);
    if (failure === "clear_session") await hangUp(page);
    else await page.clock.runFor(620);
    await expect(page.getByRole("alert")).toContainText(
      failure === "clear_session" ? /Couldn’t close/ : /Couldn’t save/,
    );
    expect(await requests(page)).toEqual([]);
    await page.evaluate(() => {
      sessionStorage.removeItem("refuseClear");
      sessionStorage.removeItem("archiveFailure");
    });
    await press(page, failure === "clear_session" ? "Try closing again" : "Try saving again");
    await expect(page.locator(".conversation-timeline")).toBeVisible();
    await expect(page.getByText(/checkout/)).toBeVisible();
    expect(await list(page)).toHaveLength(1);
    await expect.poll(() => stored(page, "studio")).toBe("idle");
    expect((await latest(page)).ranges.you.length).toBeGreaterThan(0);
    if (failure === "clear_session") {
      await settle(page);
      expect(await requests(page)).toHaveLength(1);
    } else expect(await requests(page)).toHaveLength(0);
  });
}

test("quitting saves the exchange for local replay without billing a review", async ({ page }) => {
  await ready(page);
  await begin(page);
  await reply(page);
  await command(page, "quit");
  await expect(page.getByRole("dialog", { name: "Quit Lisani?" })).toContainText("History");
  await press(page, "Cancel");
  await expect(page.getByRole("button", { name: "Unmute" })).toBeVisible();
  await command(page, "quit");
  await press(page, "Quit");
  await expect.poll(() => stored(page, "studio")).toBe("quit");
  expect((await latest(page)).turns.length).toBeGreaterThanOrEqual(3);
  expect(await requests(page)).toEqual([]);
});

test("quitting during hangup keeps the saved call and skips the paid review", async ({ page }) => {
  await ready(page);
  await begin(page);
  await reply(page);
  await page.evaluate(() => {
    const bridge = Reflect.get(window, "__TAURI_INTERNALS__");
    const invoke = bridge.invoke.bind(bridge);
    bridge.invoke = async (command: string, args: Record<string, unknown>) => {
      if (command === "clear_session" && !args.quit) {
        sessionStorage.setItem("releasing", "yes");
        await new Promise<void>((resolve) =>
          window.addEventListener("allow-release", () => resolve(), { once: true }),
        );
      }
      return invoke(command, args);
    };
  });
  await hangUp(page);
  await expect.poll(() => stored(page, "releasing")).toBe("yes");
  await command(page, "quit");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.evaluate(() => window.dispatchEvent(new Event("allow-release")));
  await expect.poll(() => stored(page, "studio")).toBe("quit");
  expect(await list(page)).toHaveLength(1);
  expect(await requests(page)).toEqual([]);
});

test("a failed private note update can be retried without another analysis", async ({ page }) => {
  await review(page);
  await settle(page);
  await press(page, "Private reflection");
  await page.getByLabel("Private note").fill("I said what I meant.");
  await set(page, "archiveFailure", "archive_update");
  await press(page, "Save changes");
  await expect(page.getByRole("alert")).toContainText(/latest changes/);
  await page.evaluate(() => sessionStorage.removeItem("archiveFailure"));
  await press(page, "Try again");
  await expect(page.getByRole("alert")).toHaveCount(0);
  expect((await latest(page)).reflection).toBe("I said what I meant.");
  expect(await requests(page)).toHaveLength(1);
});

for (const step of ["archive_remove", "clear_session"]) {
  test(`retry after ${step} can never save or upload a discarded conversation`, async ({
    page,
  }) => {
    await ready(page);
    await begin(page);
    await page.clock.runFor(620);
    await reply(page);
    if (step === "archive_remove") await set(page, "archiveFailure", step);
    else await set(page, "refuseClear");
    await press(page, "Discard call");
    await press(page, "Discard");
    await expect(page.getByRole("alert")).toContainText(
      step === "archive_remove" ? "Couldn’t delete" : "Couldn’t close",
    );
    await expect(page.getByRole("button", { name: "Try saving again" })).toHaveCount(0);
    await page.evaluate(() => {
      sessionStorage.removeItem("refuseClear");
      sessionStorage.removeItem("archiveFailure");
    });
    await press(page, step === "archive_remove" ? "Try deleting again" : "Try closing again");
    await expect(page.getByRole("button", { name: "Start", exact: true })).toBeVisible();
    await page.clock.runFor(2000);
    expect(await list(page)).toEqual([]);
    expect(await requests(page)).toEqual([]);
    expect(await stored(page, "archive_remove")).toBe(step === "archive_remove" ? "2" : "1");
  });
}

for (const pending of ["discard", "quit", "cancel", "camera"]) {
  test(`the muted call timeout still applies during ${pending}`, async ({ page }) => {
    await ready(page);
    await begin(page);
    await reply(page);
    await page.clock.runFor(600);
    if (pending === "camera") {
      await set(page, "cameraAccess");
      await press(page, "Turn on camera");
      await expect(page.getByRole("img", { name: "Your camera preview" })).toBeVisible();
      await page.evaluate(() => window.dispatchEvent(new Event("blur")));
      await expect.poll(() => stored(page, "recordCamera")).toBe("false");
    } else if (pending === "quit") {
      await command(page, "quit");
    } else {
      await press(page, "Discard call");
    }
    await expect(page.getByRole("dialog")).toHaveCount(pending === "camera" ? 0 : 1);
    await page.clock.fastForward(110_000);
    if (pending === "cancel") await page.keyboard.press("Escape");
    expect(await stored(page, "conversationEnds")).toBeNull();
    await page.clock.fastForward(71_000);
    await expect.poll(() => stored(page, "conversationEnds")).toBe("1");
    await expect(page.locator(".conversation-timeline")).toBeVisible();
    expect((await latest(page)).status).toBe("partial");
    expect(await requests(page)).toEqual([]);
  });
}
