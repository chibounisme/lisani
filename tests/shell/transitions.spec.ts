import { expect, type Page, test } from "@playwright/test";
import { begin, hangUp, ready, reply } from "../support/conversation";
import { openDesktop, press } from "../support/desktop";
import { command, enlargeText, stored } from "../support/features";
import { connect } from "../support/onboarding";

async function watchTransitions(page: Page) {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.addInitScript(() => {
    document.addEventListener("animationstart", (event) => {
      if (
        event.animationName !== "page-in" ||
        !event.pseudoElement.startsWith("::view-transition-new(")
      )
        return;
      // WebKit can label the incoming animation with the departing view's name.
      const destination = document.querySelector("main")?.dataset.page;
      sessionStorage.setItem("animatedPage", destination ?? "session");
    });
  });
}

async function expectTransition(page: Page, destination: string) {
  await expect.poll(() => stored(page, "animatedPage")).toBe(destination);
  await page.evaluate(async () => {
    await document.activeViewTransition?.finished;
    sessionStorage.removeItem("animatedPage");
  });
}

test("sidebar navigation animates the incoming page and help restores keyboard focus", async ({
  page,
}) => {
  await watchTransitions(page);
  await openDesktop(page);
  const navigation = page.getByRole("navigation");
  for (const name of ["History", "Stats", "Usage", "Settings"]) {
    const button = navigation.getByRole("button", { name, exact: true });
    await button.press("Enter");
    await expectTransition(page, name === "History" ? "progress" : name.toLowerCase());
    await expect(button).toHaveAttribute("aria-current", "page");
    await expect(page.getByRole("heading", { name, level: 1 })).toBeVisible();
  }
  const help = page.getByRole("button", { name: "Help", exact: true });
  await help.press("Enter");
  await expectTransition(page, "help");
  await expect(page.getByRole("heading", { name: "Help" })).toBeFocused();
  await command(page, "about");
  await expect(page.getByRole("heading", { name: "Lisani" })).toBeFocused();
  await command(page, "shortcuts");
  await expect(page.getByRole("heading", { name: "Keyboard shortcuts" })).toBeFocused();
  expect(await stored(page, "animatedPage")).toBeNull();
  await page.keyboard.press("Escape");
  await expectTransition(page, "settings");
  await expect(help).toBeFocused();
  await press(page, "Practice");
  await expectTransition(page, "today");
});

test("Appearance changes by keyboard without shifting the Settings controls", async ({ page }) => {
  await watchTransitions(page);
  await page.setViewportSize({ width: 760, height: 580 });
  await openDesktop(page);
  await enlargeText(page);
  await page.locator("html").evaluate((root) => root.setAttribute("dir", "rtl"));
  await press(page, "Settings");
  await expectTransition(page, "settings");
  const appearance = page.getByRole("group", { name: "Appearance" });
  const layout = () =>
    page
      .locator(".page-header, .settings .segments button, .settings select")
      .evaluateAll((elements) => elements.map((el) => el.getBoundingClientRect().toJSON()));
  const system = appearance.getByRole("button", { name: "System" });
  const light = appearance.getByRole("button", { name: "Light" });
  const dark = appearance.getByRole("button", { name: "Dark" });
  await expect(system).toHaveAttribute("aria-pressed", "true");
  await system.focus();
  const before = await layout();
  await system.press("ArrowLeft");
  await expect(light).toBeFocused();
  await expect(light).toHaveAttribute("aria-pressed", "true");
  await expect(system).toHaveAttribute("aria-pressed", "false");
  expect(await layout()).toEqual(before);
  await light.press("ArrowLeft");
  await expect(dark).toBeFocused();
  await expect(dark).toHaveAttribute("aria-pressed", "true");
  expect(await layout()).toEqual(before);
  expect(await stored(page, "animatedPage")).toBeNull();

  await appearance.evaluate(async (el) => {
    await Promise.all(el.getAnimations({ subtree: true }).map((animation) => animation.finished));
  });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await dark.press("ArrowLeft");
  await expect(system).toHaveAttribute("aria-pressed", "true");
  expect(await appearance.evaluate((el) => el.getAnimations({ subtree: true }).length)).toBe(0);
});

test("a call opens review and restores timeline focus without animating each moment", async ({
  page,
}) => {
  await watchTransitions(page);
  await ready(page);
  await expect(page.getByRole("radio", { checked: true })).toHaveCount(1);
  await begin(page);
  await expectTransition(page, "session");
  await page.clock.runFor(650);
  await reply(page);
  await page.clock.runFor(650);
  await reply(page);
  await hangUp(page);
  await expectTransition(page, "review");
  const timeline = page.getByRole("region", { name: "Conversation timeline" });
  await expect(timeline).toBeVisible();
  const answers = timeline.locator('.exchange[data-speaker="you"] .spoken');
  await expect(answers).toHaveCount(2);
  for (const answer of await answers.all()) {
    await answer.press("Enter");
    await expect(page.locator(".moment")).toBeVisible();
    await expect(timeline).toBeHidden();
    await page.keyboard.press("Escape");
    await expect(answer).toBeFocused();
    await expect(timeline).toBeVisible();
    await page.evaluate(() => document.activeViewTransition?.finished);
    expect(await stored(page, "animatedPage")).toBeNull();
  }
  await command(page, "rehearsal");
  await expectTransition(page, "today");
  await expect(page.getByRole("radio", { checked: true })).toBeFocused();
  expect(await stored(page, "conversationStarts")).toBe("1");
});

test("setup and Breathing animate without starting a recording", async ({ page }) => {
  await watchTransitions(page);
  await openDesktop(page, { firstRun: true, micAccess: "prompt" });
  await press(page, "Get started");
  await connect(page);
  await expectTransition(page, "onboarding");
  await expect(page.getByRole("heading", { name: "Use your microphone" })).toBeFocused();
  await press(page, "Allow microphone");
  await expectTransition(page, "today");
  await press(page, "Breathing");
  await expectTransition(page, "breath");
  await expect(page.locator(".breath-setup")).toBeVisible();
  await page.keyboard.press("Escape");
  await expectTransition(page, "today");
  await expect(page.getByRole("button", { name: "Breathing" })).toBeFocused();
  expect(await stored(page, "micStarts")).toBeNull();
});

test("closing the window while a practice opens still asks before quitting", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await openDesktop(page);
  await expect.poll(() => stored(page, "menu")).toBe("ready");
  await page.evaluate(() => {
    const start = document.startViewTransition.bind(document);
    document.startViewTransition = (update) => {
      document.startViewTransition = start;
      window.dispatchEvent(new CustomEvent("test-command", { detail: "quit" }));
      return start(update);
    };
  });
  await page.getByRole("radio", { name: "Order a coffee" }).check();
  await press(page, "Start");
  const quit = page.getByRole("dialog", { name: "Quit Lisani?" });
  await expect(quit).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(1);
  await quit.getByRole("button", { name: "Cancel" }).click();
  expect(await stored(page, "studio")).toBe("busy");
  const connect = page.getByRole("dialog", { name: "Connect to OpenAI" });
  await expect(connect).toBeVisible();
  await connect.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByRole("button", { name: "Start" })).toBeVisible();
  await page.getByRole("radio", { name: "Order a coffee" }).check();
  await press(page, "Start");
  await expect(connect).toBeVisible();
  await expect(quit).toHaveCount(0);
});

test("rapid menu commands leave the last destination active and the scenario selected", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await openDesktop(page);
  const choice = page.getByRole("radio", { name: "Reschedule an appointment" });
  await choice.check();
  await command(page, "usage");
  await expect(page.getByRole("heading", { name: "Usage", exact: true })).toBeVisible();
  await page.evaluate(() => {
    for (const detail of ["progress", "stats", "usage", "settings", "rehearsal"]) {
      window.dispatchEvent(new CustomEvent("test-command", { detail }));
    }
  });
  await expect(choice).toBeFocused();
  await page.evaluate(() => document.activeViewTransition?.finished);
  await expect(page.getByRole("button", { name: "Practice" })).toHaveAttribute(
    "aria-current",
    "page",
  );
  await expect(choice).toBeFocused();
  await expect(choice).toBeChecked();
  expect(errors).toEqual([]);
});
