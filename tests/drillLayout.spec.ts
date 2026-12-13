import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { openDesktop, press } from "./desktop";
import { mockVoices, us, voiceState } from "./voices";

async function openDrill(page: Page, name: string) {
  await openDesktop(page, { mac: true });
  await press(page, "Practice");
  await press(page, name);
}

async function checkAccess(page: Page) {
  const { violations } = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  expect(
    violations.flatMap((issue) =>
      issue.nodes.map((node) => [issue.id, node.target, node.failureSummary]),
    ),
  ).toEqual([]);
  const overflow = await page
    .locator("main, dialog[open]")
    .evaluateAll((elements) =>
      elements.some((element) => element.scrollWidth > element.clientWidth + 1),
    );
  expect(overflow).toBe(false);
}

test("the call opens on the task and keyboard changes keep focus on the selected mode", async ({
  page,
}) => {
  await openDrill(page, "Practice call");
  const title = page.getByRole("heading", { level: 1 });
  await expect(title).toBeFocused();
  await page.getByRole("button", { name: "Test", exact: true }).focus();
  await page.keyboard.press("Space");
  await expect(page.getByRole("button", { name: "Test", pressed: true })).toBeFocused();
  await expect(page.getByRole("main", { name: "Practice call" })).toBeVisible();
  await expect(page.getByText(/Simulated call/)).toBeVisible();
  await checkAccess(page);
});

test("switching audience keeps the facts separate from the task", async ({ page }) => {
  await openDrill(page, "Switch audiences");
  const title = page.getByRole("heading", { level: 1 });
  await expect(title).toHaveText("Brief the engineer on duty.");
  await expect(page.getByText(/A login outage/)).toBeVisible();
  await press(page, "Start speaking");
  await press(page, "Done speaking");
  await press(page, "Switch to the customer");
  await expect(title).toHaveText("Explain the same incident to a customer.");
  await expect(page.getByText(/A login outage/)).toBeVisible();
});

test("the speaker can scroll a long personal passage from the keyboard", async ({ page }) => {
  await page.setViewportSize({ width: 760, height: 580 });
  await openDrill(page, "Pace a sentence");
  await press(page, "My own text");
  await page
    .getByLabel("Your passage")
    .fill("أَهْلًا يَا لَيْلَى.\nWhat time does the train leave?\n".repeat(45));
  await press(page, "Use my words");
  const passage = page.getByRole("region", { name: "Reading passage" });
  await expect(passage).toHaveCSS("direction", "rtl");
  const systemFont = await page.evaluate(() => getComputedStyle(document.body).fontFamily);
  await expect(passage).toHaveCSS("font-family", systemFont);
  await expect(passage).toHaveCSS("letter-spacing", "normal");
  await expect(passage).toHaveCSS("unicode-bidi", "plaintext");
  await expect(passage).toHaveAttribute("tabindex", "0");
  await passage.focus();
  await expect(passage).toBeFocused();
  await page.keyboard.press("End");
  await expect.poll(() => passage.evaluate((element) => element.scrollTop)).toBeGreaterThan(0);
  await expect(page.getByRole("button", { name: "Start speaking" })).toBeInViewport({ ratio: 1 });
  await checkAccess(page);
});

test("a personal passage stays quiet and local with narration and OpenAI enabled", async ({
  page,
}) => {
  const time = Date.now();
  await page.clock.install({ time });
  await mockVoices(page, [us]);
  await page.addInitScript(() =>
    localStorage.setItem(
      "lisani.preferences.v1",
      JSON.stringify({ narration: true, provider: true }),
    ),
  );
  await openDesktop(page);
  await page.clock.pauseAt(time + 10_000);
  await press(page, "Practice");
  await press(page, "Read a verse");
  await page.clock.runFor(300);
  await expect.poll(() => voiceState(page, "utterances")).toBe("1");
  await press(page, "My own text");
  await page.getByLabel("Your passage").fill("The moon was still above the station.");
  await press(page, "Use my words");
  await page.clock.runFor(500);
  expect(await voiceState(page, "speaking")).toBeNull();
  expect(await voiceState(page, "utterances")).toBe("1");
  await press(page, "Start speaking");
  await press(page, "Done speaking");
  await expect(page.getByRole("button", { name: "Play answer" })).toBeVisible();
  await expect(page.getByRole("button", { name: /OpenAI|Analyze/ })).toHaveCount(0);
  expect(await page.evaluate(() => sessionStorage.getItem("sends"))).toBeNull();
  expect(await page.evaluate(() => sessionStorage.getItem("request_coaching"))).toBeNull();
});

test("the listener gets an unmarked map and all three choices in the compact window", async ({
  page,
}) => {
  await page.addInitScript(() =>
    localStorage.setItem("lisani.preferences.v1", JSON.stringify({ largeText: true })),
  );
  await page.setViewportSize({ width: 760, height: 580 });
  await page.emulateMedia({ colorScheme: "dark", contrast: "more" });
  await openDrill(page, "Give directions");
  await press(page, "Start speaking");
  await press(page, "Done speaking");
  await press(page, "Check with a listener");
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText("Entrance", { exact: true })).toHaveCount(2);
  for (const name of ["Beside the pharmacy", "Beside the bakery", "Unclear"]) {
    await expect(dialog.getByRole("button", { name })).toBeInViewport({ ratio: 1 });
  }
  await checkAccess(page);
});

for (const name of ["Read a verse", "Present and take questions", "Give directions"]) {
  test(`${name} keeps the recording controls visible with larger text in a compact RTL window`, async ({
    page,
  }) => {
    await page.addInitScript(() =>
      localStorage.setItem("lisani.preferences.v1", JSON.stringify({ largeText: true })),
    );
    await page.setViewportSize({ width: 760, height: 580 });
    await page.emulateMedia({ colorScheme: "dark" });
    await openDrill(page, name);
    await page.evaluate(() => {
      document.documentElement.dir = "rtl";
    });
    await expect(page.locator("html")).toHaveClass("large");
    await expect(page.getByRole("button", { name: "Start speaking" })).toBeInViewport({ ratio: 1 });
    await expect(page.getByRole("button", { name: "Continue without recording" })).toBeInViewport({
      ratio: 1,
    });
    await checkAccess(page);
    await press(page, "Start speaking");
    await expect(page.getByRole("button", { name: "Done speaking" })).toBeInViewport({ ratio: 1 });
    await expect(page.getByRole("button", { name: "Cancel recording" })).toBeInViewport({
      ratio: 1,
    });
    await press(page, "Cancel recording");
    await expect(page.getByRole("button", { name: "Start speaking" })).toBeInViewport({ ratio: 1 });
  });
}
