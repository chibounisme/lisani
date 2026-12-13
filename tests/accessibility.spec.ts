import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { openDesktop, press } from "./desktop";
import { command } from "./features";

async function checkScreen(page: Page, name: string) {
  const { violations } = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  const issues = violations.flatMap((v) => v.nodes.map((n) => [v.id, n.target, n.failureSummary]));
  expect.soft(issues, name).toEqual([]);
  const overflow = await page.evaluate(() =>
    [document.documentElement, ...document.querySelectorAll("main, dialog[open], .content")].some(
      (el) => el.scrollWidth > el.clientWidth + 1,
    ),
  );
  expect.soft(overflow, name).toBe(false);
}

test("practice and settings stay readable with a keyboard and no network", async ({ page }) => {
  const outside: string[] = [];
  await page.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if (url.hostname === "127.0.0.1") return route.continue();
    outside.push(url.origin);
    return route.abort();
  });
  await openDesktop(page, { model: "missing" });
  await checkScreen(page, "Today");
  await command(page, "rehearsal");
  await checkScreen(page, "Rehearsal");
  await page.keyboard.press("Escape");
  await press(page, "Settings");
  await checkScreen(page, "Settings");
  await page.getByRole("switch", { name: "Larger text" }).check();
  await page.emulateMedia({ colorScheme: "dark" });
  await page.setViewportSize({ width: 760, height: 580 });
  await press(page, "Practice");
  await checkScreen(page, "Library");
  await press(page, "Today");
  await press(page, "Start practice");
  await checkScreen(page, "Prompt");
  await page.keyboard.press("ControlOrMeta+Enter");
  await expect(page.getByText("Recording", { exact: true })).toBeVisible();
  await checkScreen(page, "Recording");
  await page.keyboard.press("ControlOrMeta+Enter");
  await checkScreen(page, "First review");
  await press(page, "Ask a follow-up");
  await checkScreen(page, "Follow-up");
  await press(page, "Start speaking");
  await press(page, "Done speaking");
  await press(page, "Timing and delivery");
  await checkScreen(page, "Review");
  await press(page, "Finish");
  await checkScreen(page, "Finish");
  await press(page, "Save and finish");
  await press(page, "Progress");
  await checkScreen(page, "Progress");
  expect(outside).toEqual([]);
});

test("Escape from Finish restores focus and the scrolled review", async ({ page }) => {
  await page.setViewportSize({ width: 760, height: 580 });
  await openDesktop(page);
  for (const name of [
    "Start practice",
    "Start speaking",
    "Done speaking",
    "Ask a follow-up",
    "Start speaking",
    "Done speaking",
    "Timing and delivery",
  ])
    await press(page, name);
  const title = page.getByRole("heading", { level: 1 });
  const finish = page.getByRole("button", { name: "Finish", exact: true });
  const scroll = () => page.locator(".session").evaluate((element) => element.scrollTop);
  await page.mouse.move(380, 300);
  await page.mouse.wheel(0, 2500);
  await expect(title).not.toBeInViewport();
  await finish.focus();
  const position = await scroll();
  await page.keyboard.press("Enter");
  const sheet = page.getByRole("dialog", { name: "Finish practice" });
  await expect(sheet.getByRole("button", { name: "Close" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(finish).toBeFocused();
  await expect(
    page.getByRole("button", { name: "Timing and delivery", expanded: true }),
  ).toBeVisible();
  expect(await scroll()).toBe(position);
  await expect(title).not.toBeInViewport();
});

test("removing a key returns focus to Saved keys or the provider’s Add key button", async ({
  page,
}) => {
  await page.setViewportSize({ width: 760, height: 580 });
  await openDesktop(page);
  await press(page, "Settings");
  await page.getByRole("switch", { name: "Larger text" }).check();
  await page.evaluate(() => {
    document.documentElement.dir = "rtl";
    for (const name of ["openai", "gemini", "openrouter"])
      sessionStorage.setItem(`${name}Saved`, "yes");
  });
  const enter = async (name: string) => {
    await page.getByRole("button", { name, exact: true }).focus();
    await page.keyboard.press("Enter");
  };
  await enter("Saved keys");
  const list = page.getByRole("dialog", { name: "Saved keys" });
  await expect(list.getByRole("button", { name: /^Replace/ })).toHaveCount(3);
  await checkScreen(page, "Three saved providers");
  for (const button of await list.getByRole("button").all()) {
    await expect(button).toBeInViewport({ ratio: 1 });
  }
  await enter("Remove Google Gemini key");
  await enter("Remove key");
  await expect(page.getByRole("button", { name: "Saved keys" })).toBeFocused();
  await enter("Coaching");
  await page.getByRole("switch", { name: "Use OpenAI" }).check();
  await enter("Manage");
  await expect(list.getByRole("button", { name: /^Replace/ })).toHaveCount(2);
  await expect(list).not.toContainText("Google Gemini");
  await enter("Remove OpenAI key");
  await enter("Remove key");
  await expect(page.getByRole("button", { name: "Add key" })).toBeFocused();
});

test("the partner, voice sample and mixed-script conversation fit the small window", async ({
  page,
}) => {
  await page.setViewportSize({ width: 760, height: 580 });
  await page.emulateMedia({ colorScheme: "dark", contrast: "more" });
  await openDesktop(page, { firstRun: true, mac: true });
  await page.evaluate(() => {
    document.documentElement.classList.add("large");
    document.documentElement.dir = "rtl";
  });
  const provider = page.getByRole("combobox", { name: "Conversation partner" });
  await provider.selectOption("local");
  await checkScreen(page, "Local download");
  await provider.selectOption("openrouter");
  await page.getByLabel("Conversation model").selectOption("google/gemini-3.1-flash-lite");
  await checkScreen(page, "Long model name");
  await provider.selectOption("openai");
  await press(page, "Add key");
  await page.getByText("Voice and conversation", { exact: true }).click();
  await page.getByLabel("Partner language").selectOption("Arabic");
  await checkScreen(page, "OpenAI key and voice controls");
  const manage = page.getByRole("button", { name: "Manage" });
  await manage.focus();
  await page.keyboard.press("Enter");
  await checkScreen(page, "Saved keys");
  const remove = page.getByRole("button", { name: "Remove OpenAI key" });
  await remove.focus();
  await page.keyboard.press("Enter");
  await checkScreen(page, "Confirm key removal");
  await page.keyboard.press("Escape");
  await expect(remove).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(manage).toBeFocused();
  await page.getByRole("button", { name: "Test voice" }).focus();
  await page.keyboard.press("Enter");
  await checkScreen(page, "Confirm sample");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Test voice" })).toBeFocused();
  await press(page, "Finish setup");
  await press(page, "Partner · OpenAI");
  await checkScreen(page, "Change partner");
  await page.keyboard.press("Escape");
  await press(page, "Start practice");
  await checkScreen(page, "Start conversation");
  await page.evaluate(() =>
    sessionStorage.setItem("conversationText", "هل يناسبك يوم الخميس الساعة 3 PM؟"),
  );
  await press(page, "Start conversation");
  const line = page.getByRole("heading", { name: /الخميس/ });
  await expect(line).toBeVisible();
  await checkScreen(page, "Arabic partner with English controls");
  await press(page, "Type a reply");
  const reply = page.getByLabel("Your reply");
  await expect(reply).toBeFocused();
  await reply.fill("نعم، Thursday بعد الظهر.");
  await checkScreen(page, "Edit reply");
  await press(page, "Send reply");
  await press(page, "End conversation");
  await expect(page.getByText("نعم، Thursday بعد الظهر.")).toBeVisible();
  await checkScreen(page, "Conversation review");
});
