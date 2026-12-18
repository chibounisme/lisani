import { expect, type Page, test } from "@playwright/test";
import { begin, ready, reply } from "./conversation";
import { openDesktop, press } from "./desktop";
import { command, stored } from "./features";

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

test("sidebar navigation animates the incoming page and About restores keyboard focus", async ({
  page,
}) => {
  await watchTransitions(page);
  await openDesktop(page);
  for (const name of ["Practice", "Progress", "Settings"]) {
    const button = page.getByRole("button", { name, exact: true });
    await button.press("Enter");
    await expectTransition(page, name.toLowerCase());
    await expect(button).toHaveAttribute("aria-current", "page");
    await expect(page.getByRole("heading", { name, level: 1 })).toBeVisible();
  }
  const about = page.getByRole("button", { name: "About Lisani" });
  await about.press("Enter");
  await expectTransition(page, "about");
  await expect(page.getByRole("heading", { name: "About Lisani" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expectTransition(page, "settings");
  await expect(about).toBeFocused();
  await press(page, "Today");
  await expectTransition(page, "today");
});

test("a conversation animates through review, then returns to its library row", async ({
  page,
}) => {
  await watchTransitions(page);
  await ready(page);
  await expectTransition(page, "session");
  await expect(page.getByRole("heading", { name: "Ship or wait?" })).toBeFocused();
  await begin(page);
  await expectTransition(page, "session");
  await reply(page);
  await press(page, "End conversation");
  await expectTransition(page, "session");
  await expect(page.getByRole("heading", { name: "Review" })).toBeFocused();
  const finish = page.getByRole("button", { name: "Finish", exact: true });
  await finish.press("Enter");
  await expect(page.getByRole("heading", { name: "Finish practice" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(finish).toBeFocused();
  await finish.press("Enter");
  await press(page, "Save and finish");
  await expectTransition(page, "practice");
  await expect(page.getByRole("button", { name: /Ship or wait/ })).toBeFocused();
  expect(await stored(page, "conversationStarts")).toBe("1");
});

test("typed replies and transcript review animate on entry, cancel and send", async ({ page }) => {
  await watchTransitions(page);
  await ready(page, { openai: "gpt-6-luna" });
  await expectTransition(page, "session");
  await begin(page);
  await expectTransition(page, "session");
  await press(page, "Type a reply");
  await expectTransition(page, "session");
  await expect(page.getByLabel("Your reply")).toBeFocused();
  await press(page, "Cancel");
  await expectTransition(page, "session");
  await press(page, "Start speaking");
  await press(page, "Done speaking");
  await expectTransition(page, "session");
  await expect(page.getByLabel("Your reply")).toBeFocused();
  expect(await stored(page, "conversationReplies")).toBe("1");
  await press(page, "Send reply");
  await expectTransition(page, "session");
  await expect(page.getByRole("heading", { name: /Thursday/ })).toBeVisible();
  expect(await stored(page, "conversationReplies")).toBe("2");
});

test("setup and Quick breath animate without starting a recording", async ({ page }) => {
  await watchTransitions(page);
  await openDesktop(page, { firstRun: true });
  await press(page, "Add key");
  await press(page, "Use OpenAI");
  await expectTransition(page, "onboarding");
  await expect(page.getByRole("heading", { name: "Set up your microphone" })).toBeFocused();
  await press(page, "Skip to Today");
  await expectTransition(page, "today");
  await press(page, "Quick breath");
  await expectTransition(page, "session");
  await expect(page.getByRole("heading", { name: "Quick breath" })).toBeFocused();
  await press(page, "Done");
  await expectTransition(page, "today");
  await expect(page.getByRole("button", { name: "Quick breath" })).toBeVisible();
  expect(await stored(page, "micStarts")).toBeNull();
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
  await command(page, "practice");
  await expect(page.getByRole("heading", { name: "Practice" })).toBeVisible();
  await page.evaluate(() => {
    for (const detail of ["progress", "settings", "rehearsal"]) {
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
    await press(page, "Practice");
    await press(page, "New rehearsal");
    await expect(page.getByRole("textbox", { name: "What do you want to say?" })).toBeFocused();
    expect(await stored(page, "transitionStarted")).toBeNull();
  });
}
