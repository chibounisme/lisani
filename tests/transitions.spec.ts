import { expect, type Page, test } from "@playwright/test";
import { begin, hangUp, ready, reply } from "./conversation";
import { introduce, openDesktop, press } from "./desktop";
import { command, enlargeText, stored } from "./features";
import { connect } from "./onboarding";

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

test("every pair of sidebar pages animates in both directions", async ({ page }) => {
  await watchTransitions(page);
  await openDesktop(page);
  test.setTimeout(60_000);
  const navigation = page.getByRole("navigation");
  await expect(navigation).toBeVisible();
  const names = await navigation.getByRole("button").allTextContents();

  async function visit(name: string) {
    await navigation.getByRole("button", { name, exact: true }).click();
    const pages: Record<string, string> = {
      Practice: "today",
      Breathing: "breath",
      Help: "shortcuts",
    };
    await expectTransition(page, pages[name] ?? name.toLowerCase());
  }

  for (const [index, origin] of names.slice(0, -1).entries()) {
    if (index > 0) await visit(origin);
    for (const destination of names.slice(index + 1)) {
      await visit(destination);
      await visit(origin);
    }
  }
});

test("sidebar navigation animates the incoming page and help restores keyboard focus", async ({
  page,
}) => {
  await watchTransitions(page);
  await openDesktop(page);
  for (const name of ["Progress", "Usage", "Settings"]) {
    const button = page.getByRole("button", { name, exact: true });
    await button.press("Enter");
    await expectTransition(page, name.toLowerCase());
    await expect(button).toHaveAttribute("aria-current", "page");
    await expect(page.getByRole("heading", { name, level: 1 })).toBeVisible();
  }
  const help = page.getByRole("button", { name: "Help", exact: true });
  await help.press("Enter");
  await expectTransition(page, "shortcuts");
  const about = page.getByRole("button", { name: "About Lisani" });
  await about.press("Enter");
  await expectTransition(page, "about");
  await expect(page.getByRole("heading", { name: "Help" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expectTransition(page, "settings");
  await expect(help).toBeFocused();
  await press(page, "Practice");
  await expectTransition(page, "today");
});

test("Settings switches sections by keyboard without shifting the controls", async ({ page }) => {
  await watchTransitions(page);
  await page.setViewportSize({ width: 760, height: 580 });
  await openDesktop(page);
  await enlargeText(page);
  await page.locator("html").evaluate((root) => root.setAttribute("dir", "rtl"));
  await press(page, "Settings");
  await expectTransition(page, "settings");
  const tabs = page.getByRole("group", { name: "Settings sections" });
  const layout = () =>
    page
      .locator(".page-header, .settings > .segments button")
      .evaluateAll((elements) => elements.map((el) => el.getBoundingClientRect().toJSON()));
  const before = await layout();
  const general = tabs.getByRole("button", { name: "General" });
  const ai = tabs.getByRole("button", { name: "AI settings" });
  const conversation = tabs.getByRole("button", { name: "Conversation" });
  await expect(general).toHaveAttribute("aria-pressed", "true");
  await general.press("ArrowLeft");
  await expect(ai).toBeFocused();
  await expect(ai).toHaveAttribute("aria-pressed", "true");
  await expect(general).toHaveAttribute("aria-pressed", "false");
  await expect(page.getByRole("region", { name: "AI settings" })).toBeVisible();
  expect(await layout()).toEqual(before);
  await ai.press("ArrowLeft");
  await expect(conversation).toBeFocused();
  await expect(page.getByRole("region", { name: "Conversation" })).toBeVisible();
  await expect(conversation).toHaveAttribute("aria-pressed", "true");
  expect(await layout()).toEqual(before);
  expect(await stored(page, "animatedPage")).toBeNull();

  await tabs.evaluate(async (el) => {
    await Promise.all(el.getAnimations({ subtree: true }).map((animation) => animation.finished));
  });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await press(page, "General");
  await expect(page.getByRole("region", { name: "General" })).toBeVisible();
  expect(await tabs.evaluate((el) => el.getAnimations({ subtree: true }).length)).toBe(0);
});

test("a rehearsal animates through review and Finish, then returns to Practice", async ({
  page,
}) => {
  await watchTransitions(page);
  await ready(page);
  await expect(page.getByRole("radio", { checked: true })).toHaveCount(1);
  await begin(page);
  await expectTransition(page, "session");
  await reply(page);
  await reply(page);
  await hangUp(page);
  await expectTransition(page, "session");
  await expect(page.getByRole("heading", { name: "Review", exact: true })).toBeFocused();
  await press(page, "Answers");
  await page.getByRole("button", { name: "Answer 1", exact: true }).press("Enter");
  await expect(
    page.getByRole("button", { name: "Answer 1", exact: true, pressed: true }),
  ).toBeFocused();
  await press(page, "Answer 2");
  await expect(
    page.getByRole("button", { name: "Answer 2", exact: true, pressed: true }),
  ).toBeVisible();
  await page.evaluate(() => document.activeViewTransition?.finished);
  expect(await stored(page, "animatedPage")).toBeNull();
  await press(page, "Finish");
  await expectTransition(page, "session");
  await expect(page.getByRole("heading", { name: "Save practice" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expectTransition(page, "session");
  await expect(page.getByRole("button", { name: "Finish", exact: true })).toBeFocused();
  await press(page, "Finish");
  await expectTransition(page, "session");
  await press(page, "Save");
  await expectTransition(page, "today");
  await expect(page.getByRole("radio", { checked: true })).toBeFocused();
  expect(await stored(page, "conversationStarts")).toBe("1");
});

test("setup and Breathing animate without starting a recording", async ({ page }) => {
  await watchTransitions(page);
  await openDesktop(page, { firstRun: true });
  await introduce(page);
  await connect(page);
  await expectTransition(page, "onboarding");
  await expect(page.getByRole("heading", { name: "Check your microphone" })).toBeFocused();
  await press(page, "Done");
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
    for (const detail of ["progress", "usage", "settings", "rehearsal"]) {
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
