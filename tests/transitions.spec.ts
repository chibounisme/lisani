import { expect, type Page, test } from "@playwright/test";
import { begin, ready, reply } from "./conversation";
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
  const navigation = page.getByRole("navigation");
  await expect(navigation).toBeVisible();
  const names = await navigation.getByRole("button").allTextContents();

  async function visit(name: string) {
    await navigation.getByRole("button", { name, exact: true }).click();
    await expectTransition(page, name.toLowerCase());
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
  const about = page.getByRole("button", { name: "About Lisani" });
  await about.press("Enter");
  await expectTransition(page, "about");
  await expect(page.getByRole("heading", { name: "About Lisani" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expectTransition(page, "settings");
  await expect(about).toBeFocused();
  await press(page, "Today");
  await expectTransition(page, "today");
});

test("Settings moves the pill while the heading, card and tabs stay put", async ({ page }) => {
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
      .locator(".page-header, .settings, .tabs button")
      .evaluateAll((elements) => elements.map((el) => el.getBoundingClientRect().toJSON()));
  const before = await layout();
  await tabs.evaluate((group) => {
    document.addEventListener("transitionrun", (event) => {
      if (event.target === group && event.pseudoElement === "::after")
        sessionStorage.setItem("movingPill", "yes");
    });
  });
  await press(page, "Providers");
  await expect(page.getByRole("region", { name: "Providers" })).toBeVisible();
  expect(await layout()).toEqual(before);
  await expect.poll(() => stored(page, "movingPill")).toBe("yes");

  const conversation = tabs.getByRole("button", { name: "Conversation" });
  await conversation.press("Enter");
  await expect(conversation).toBeFocused();
  await expect(page.getByRole("region", { name: "Conversation" })).toBeVisible();
  const pill = await tabs.evaluate(async (group) => {
    await Promise.all(group.getAnimations({ subtree: true }).map((a) => a.finished));
    const style = getComputedStyle(group, "::after");
    return {
      x: group.getBoundingClientRect().x + Number.parseFloat(style.left),
      width: Number.parseFloat(style.width),
    };
  });
  const button = await conversation.boundingBox();
  expect(button?.x).toBeCloseTo(pill.x, 1);
  expect(button?.width).toBeCloseTo(pill.width, 1);
  expect(await layout()).toEqual(before);
  expect(await stored(page, "animatedPage")).toBeNull();

  await page.emulateMedia({ reducedMotion: "reduce" });
  await press(page, "General");
  await expect(page.getByRole("region", { name: "General" })).toBeVisible();
  expect(await tabs.evaluate((el) => el.getAnimations({ subtree: true }).length)).toBe(0);
});

test("a rehearsal animates through review and Finish, then returns to Today", async ({ page }) => {
  await watchTransitions(page);
  await ready(page);
  await expectTransition(page, "session");
  await expect(page.getByRole("textbox", { name: "Conversation partner" })).toBeFocused();
  await begin(page);
  await expectTransition(page, "session");
  await reply(page);
  await reply(page);
  await press(page, "End conversation");
  await expectTransition(page, "session");
  await expect(page.getByRole("heading", { name: "Review" })).toBeFocused();
  await press(page, "Go to answer 1");
  await expect(page.getByRole("button", { name: "Answer 1", pressed: true })).toBeFocused();
  await press(page, "Answer 2");
  await expect(page.getByRole("button", { name: "Answer 2", pressed: true })).toBeVisible();
  await page.evaluate(() => document.activeViewTransition?.finished);
  expect(await stored(page, "animatedPage")).toBeNull();
  await press(page, "Finish");
  await expectTransition(page, "session");
  await expect(page.getByRole("heading", { name: "Finish practice" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expectTransition(page, "session");
  await expect(page.getByRole("button", { name: "Finish", exact: true })).toBeFocused();
  await press(page, "Finish");
  await expectTransition(page, "session");
  await press(page, "Save and finish");
  await expectTransition(page, "today");
  await expect(page.getByRole("textbox")).toBeFocused();
  expect(await stored(page, "conversationStarts")).toBe("1");
});

test("setup and Quick breath animate without starting a recording", async ({ page }) => {
  await watchTransitions(page);
  await openDesktop(page, { firstRun: true });
  await introduce(page);
  await connect(page);
  await expectTransition(page, "onboarding");
  await expect(
    page.getByRole("heading", { name: "What would you like to practise?" }),
  ).toBeFocused();
  await press(page, "Finish setup");
  await expectTransition(page, "today");
  await press(page, "Quick breath");
  await expect(page.locator("main.breath")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Quick breath" })).toBeFocused();
  await press(page, "Done");
  await expectTransition(page, "today");
  await expect(page.getByRole("button", { name: "Quick breath" })).toBeFocused();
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
  await page.getByRole("textbox").fill("Discuss a delayed train.");
  await press(page, "Review scene");
  const quit = page.getByRole("dialog", { name: "Quit Lisani?" });
  await expect(quit).toBeVisible();
  await press(page, "Continue");
  expect(await stored(page, "studio")).toBe("busy");
  await press(page, "End practice");
  await expect(page.getByRole("button", { name: "Review scene" })).toBeVisible();
  await page.getByRole("textbox").fill("Discuss a delayed train.");
  await press(page, "Review scene");
  await expect(page.getByRole("button", { name: "End practice" })).toBeVisible();
  await expect(quit).toHaveCount(0);
});

test("rapid menu commands leave the last destination active and the draft intact", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await openDesktop(page);
  const draft = page.getByRole("textbox", { name: "What do you want to say?" });
  await draft.fill("Move the book club to Friday.");
  await command(page, "usage");
  await expect(page.getByRole("heading", { name: "Usage", exact: true })).toBeVisible();
  await page.evaluate(() => {
    for (const detail of ["progress", "usage", "settings", "rehearsal"]) {
      window.dispatchEvent(new CustomEvent("test-command", { detail }));
    }
  });
  await expect(draft).toBeFocused();
  await page.evaluate(() => document.activeViewTransition?.finished);
  await expect(page.getByRole("button", { name: "Today" })).toHaveAttribute("aria-current", "page");
  await expect(draft).toBeFocused();
  await expect(draft).toHaveValue("Move the book club to Friday.");
  expect(errors).toEqual([]);
});

for (const mode of ["reduced motion", "no View Transitions API"]) {
  test(`New rehearsal restores focus with ${mode}`, async ({ page }) => {
    if (mode === "no View Transitions API") {
      await page.emulateMedia({ reducedMotion: "no-preference" });
      await page.addInitScript(() => {
        Object.defineProperty(document, "startViewTransition", { value: undefined });
      });
    } else {
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.addInitScript(() => {
        const start = document.startViewTransition.bind(document);
        document.startViewTransition = (update) => {
          sessionStorage.setItem("transitionStarted", "yes");
          return start(update);
        };
      });
    }
    await openDesktop(page);
    await press(page, "Progress");
    await press(page, "New rehearsal");
    await expect(page.getByRole("textbox", { name: "What do you want to say?" })).toBeFocused();
    expect(await stored(page, "transitionStarted")).toBeNull();
  });
}
