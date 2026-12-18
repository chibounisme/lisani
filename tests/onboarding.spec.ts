import { expect, type Page, test } from "@playwright/test";
import { openDesktop, press } from "./desktop";
import { stored } from "./features";

async function noSession(page: Page) {
  for (const key of ["micStarts", "speechPrompt", "conversationStarts", "sceneShared", "studio"]) {
    expect(await stored(page, key)).toBeNull();
  }
}

async function connect(page: Page) {
  await press(page, "Add key");
  await press(page, "Use OpenAI");
}

test("the key and microphone come before the sentence and the paid call", async ({ page }) => {
  await openDesktop(page, { firstRun: true, micAccess: "prompt", speech: "permission" });
  await expect(page.getByRole("heading", { name: "Set up OpenAI" })).toBeFocused();
  const start = page.getByRole("button", { name: "Start sample call" });
  await expect(start).toHaveCount(0);
  await page.getByText("I need an API key").click();
  await expect(page.getByText(/Create a secret key/)).toBeVisible();
  await press(page, "Get an API key");
  expect(await stored(page, "providerPage")).toBe("openai");
  await page.evaluate(() => sessionStorage.setItem("cancelKey", "yes"));
  await press(page, "Add key");
  await expect(page.getByRole("button", { name: "Use OpenAI" })).toHaveCount(0);
  await page.evaluate(() => sessionStorage.removeItem("cancelKey"));
  await connect(page);
  await expect(start).toHaveCount(0);
  expect(await stored(page, "micPrompt")).toBeNull();
  await press(page, "Allow microphone");
  await page.getByLabel("Microphone", { exact: true }).selectOption("usb");
  await press(page, "Done");
  const purpose = page.getByRole("combobox", { name: "I want to" });
  const goal = page.getByRole("combobox", { name: "so that I can" });
  await expect(purpose).toHaveValue("move an appointment");
  await goal.press("ArrowUp");
  await expect(goal).toHaveValue("see my usual dentist");
  await purpose.hover();
  await page.mouse.wheel(0, 100);
  await expect(purpose).toHaveValue("practise an interview");
  await expect(goal).toHaveValue("explain my role");
  await goal.press("ArrowDown");
  await expect(goal).toHaveValue("discuss a setback");
  const sentence = "I want to practise an interview so that I can discuss a setback.";
  await expect(page.locator(".intro-step output")).toHaveText(sentence);
  const [first, second] = await Promise.all([purpose.boundingBox(), goal.boundingBox()]);
  expect(first?.y).toBe(second?.y);
  await expect(page.getByText(/OpenAI API charges apply/)).toBeVisible();
  await noSession(page);
  await start.click();
  await expect(page.getByRole("button", { name: "Start speaking" })).toBeVisible();
  expect(await stored(page, "checkInput")).toBe("usb");
  expect(await stored(page, "conversationStarts")).toBe("1");
  expect(await stored(page, "conversationPreview")).toBe("no");
  expect(await stored(page, "micStarts")).toBeNull();
  expect(JSON.parse((await stored(page, "sceneShared")) ?? "null")).toEqual({
    situation: sentence,
    listener: "Hiring manager",
    goal: "discuss a setback",
  });
  await press(page, "Start speaking");
  await press(page, "Done speaking");
  await expect(page.getByRole("heading", { name: /Thursday/ })).toBeVisible();
  expect(await stored(page, "conversationReplies")).toBe("2");
});

test("skip never loads a saved key and a locked key cannot reach permission setup", async ({
  page,
}) => {
  await page.addInitScript(() => sessionStorage.setItem("openaiSaved", "yes"));
  await openDesktop(page, { firstRun: true, micAccess: "prompt" });
  await expect(page.getByText("Key saved")).toBeVisible();
  await press(page, "Skip to Today");
  await page.reload();
  await expect(page.getByRole("button", { name: "Start rehearsing" })).toBeVisible();
  expect(await stored(page, "openaiRestores")).toBeNull();
  await press(page, "Settings");
  await press(page, "Sample call and setup");
  await page.evaluate(() => sessionStorage.setItem("locked", "yes"));
  await press(page, "Use OpenAI");
  await expect(page.getByRole("alert")).toContainText("Allow access");
  await expect(page.getByRole("button", { name: "Allow microphone" })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await noSession(page);
});

test("permission denial can be fixed in Settings without starting a call", async ({ page }) => {
  await openDesktop(page, { firstRun: true, micAccess: "prompt" });
  await connect(page);
  await page.evaluate(() => sessionStorage.setItem("refusePermission", "yes"));
  await press(page, "Allow microphone");
  await expect(page.getByRole("button", { name: "Done", exact: true })).toHaveCount(0);
  await press(page, "Open System Settings");
  expect(await stored(page, "openedPrivacy")).toBe("yes");
  await page.evaluate(() => {
    sessionStorage.setItem("granted", "yes");
    window.dispatchEvent(new Event("focus"));
  });
  await press(page, "Done");
  await press(page, "Skip to Today");
  await noSession(page);
});

test("a restricted microphone cannot reach the call", async ({ page }) => {
  await openDesktop(page, { firstRun: true, micAccess: "restricted" });
  await connect(page);
  await expect(page.getByRole("alert")).toContainText("restricted");
  await expect(
    page.getByRole("button", { name: /Allow microphone|Open System Settings|Start sample/ }),
  ).toHaveCount(0);
  await press(page, "Skip to Today");
  await noSession(page);
});

test("an unknown permission requires a successful check for this input", async ({ page }) => {
  await openDesktop(page, { firstRun: true, micAccess: "unknown" });
  await connect(page);
  await page.evaluate(() => sessionStorage.setItem("checkFails", "yes"));
  await press(page, "Check microphone");
  await expect(page.getByText("Microphone access denied.")).toBeVisible();
  await page.evaluate(() => sessionStorage.removeItem("checkFails"));
  await press(page, "Check microphone");
  await expect(page.getByRole("button", { name: "Done", exact: true })).toBeEnabled();
  await page.getByLabel("Microphone", { exact: true }).selectOption("usb");
  await press(page, "Check microphone");
  expect(await stored(page, "checkInput")).toBe("usb");
  await press(page, "Done");
  await page.evaluate(() => sessionStorage.setItem("checkFails", "yes"));
  await press(page, "Start sample call");
  await expect(page.getByText("Microphone access denied.")).toBeVisible();
  await noSession(page);
});

test("offline or revoked access cannot send a scene", async ({ page, context }) => {
  await openDesktop(page, { firstRun: true });
  await connect(page);
  await press(page, "Done");
  await context.setOffline(true);
  await expect(page.getByRole("button", { name: "Start sample call" })).toBeDisabled();
  await context.setOffline(false);
  await page.evaluate(() => sessionStorage.setItem("micDenied", "yes"));
  await press(page, "Start sample call");
  await expect(page.getByRole("button", { name: "Open System Settings" })).toBeVisible();
  await noSession(page);
});

test("skipping a pending input check ignores the result and keeps the Today draft", async ({
  page,
}) => {
  await openDesktop(page);
  const draft = page.getByRole("textbox", { name: "What do you want to say?" });
  await draft.fill("Move the book club to Friday.");
  await press(page, "Settings");
  await press(page, "Sample call and setup");
  await connect(page);
  await press(page, "Done");
  await page.evaluate(() => sessionStorage.setItem("holdCheck", "yes"));
  await press(page, "Start sample call");
  await press(page, "Skip to Today");
  expect(await stored(page, "cancelledCheck")).toBe("yes");
  await page.evaluate(() => window.dispatchEvent(new Event("finish-check")));
  await expect(draft).toHaveValue("Move the book club to Friday.");
  await noSession(page);
});

test("a transcript model needs speech permission even when captions are off", async ({ page }) => {
  await page.addInitScript(() =>
    localStorage.setItem(
      "lisani.preferences.v1",
      JSON.stringify({
        firstRun: true,
        captions: false,
        partner: { openai: "gpt-6-luna" },
      }),
    ),
  );
  await openDesktop(page, { firstRun: true, speech: "permission" });
  await connect(page);
  await expect(page.getByRole("button", { name: "Done", exact: true })).toBeDisabled();
  await noSession(page);
  await press(page, "Allow English speech recognition");
  await press(page, "Done");
  expect(await stored(page, "conversationStarts")).toBeNull();
  await press(page, "Start sample call");
  await expect(page.getByRole("button", { name: "Start speaking" })).toBeVisible();
});

test("skipping a microphone prompt ignores a late grant", async ({ page }) => {
  await openDesktop(page, { firstRun: true, micAccess: "prompt" });
  await connect(page);
  await page.evaluate(() => sessionStorage.setItem("holdPermission", "yes"));
  await press(page, "Allow microphone");
  await press(page, "Skip to Today");
  await page.evaluate(() => window.dispatchEvent(new Event("answer-permission")));
  await expect.poll(() => stored(page, "granted")).toBe("yes");
  await expect(page.getByRole("button", { name: "Start rehearsing" })).toBeVisible();
  await noSession(page);
});

test("launching the sample from Settings keeps the existing Today draft out of the call", async ({
  page,
}) => {
  await openDesktop(page);
  const draft = page.getByRole("textbox", { name: "What do you want to say?" });
  await draft.fill("Move the book club to Friday.");
  await press(page, "Settings");
  await press(page, "Sample call and setup");
  await connect(page);
  await press(page, "Done");
  await press(page, "Start sample call");
  await expect(page.getByRole("button", { name: "Start speaking" })).toBeVisible();
  expect(await stored(page, "sceneShared")).not.toContain("book club");
  await press(page, "End conversation");
  await expect(draft).toHaveValue("Move the book club to Friday.");
});

test("reversing a swipe changes direction right away, with no motion when reduced", async ({
  page,
}) => {
  await openDesktop(page, { firstRun: true });
  await connect(page);
  await press(page, "Done");
  const picker = page.getByRole("combobox", { name: "I want to" });
  await picker.evaluate((el) => {
    for (const deltaY of [72, 42, 31, 12, 2, -45]) {
      el.dispatchEvent(new WheelEvent("wheel", { deltaY, bubbles: true, cancelable: true }));
    }
  });
  await expect(picker).toHaveValue("move an appointment");
  await picker.press("ArrowDown");
  await expect(picker).toHaveValue("practise an interview");
  const moving = () =>
    page.locator(".phrase-picker").evaluate((el) => el.getAnimations({ subtree: true }).length);
  expect(await moving()).toBe(0);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await picker.press("ArrowDown");
  expect(await moving()).toBeGreaterThan(0);
});
