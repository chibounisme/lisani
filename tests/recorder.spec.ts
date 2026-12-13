import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { openDesktop, press } from "./desktop";

async function start(page: Page, options?: Parameters<typeof openDesktop>[1]) {
  await openDesktop(page, { mac: true, ...options });
  await press(page, "Start practice");
}

test("the first question and its compact controls need no idle status", async ({ page }) => {
  await start(page);
  await expect(page.getByRole("heading", { level: 1 })).toBeFocused();
  await expect(page.getByText(/Your answer ·|Microphone off/)).toHaveCount(0);
  const record = await page.getByRole("button", { name: "Start speaking" }).boundingBox();
  const hint = await page.getByRole("button", { name: "Give me a cue" }).boundingBox();
  if (!record || !hint) throw new Error("Missing practice actions");
  expect(record.height).toBeLessThanOrEqual(36);
  expect(record.y - hint.y - hint.height).toBeLessThan(48);
});

test("keyboard cancellation returns to Start speaking while the old take is discarded", async ({
  page,
}) => {
  await start(page, { delayDiscard: true });
  await page.keyboard.press("Meta+Enter");
  const cancel = page.getByRole("button", { name: "Cancel recording" });
  const row = page.locator(".record-controls");
  expect(await row.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  await cancel.focus();
  await page.keyboard.press("Space");
  const record = page.getByRole("button", { name: "Start speaking" });
  await expect(record).toBeFocused();
  await expect(record).toBeDisabled();
  await expect(page.getByText("Discarding recording…")).toBeVisible();
  await page.keyboard.press("Meta+Enter");
  await page.evaluate(() => window.dispatchEvent(new Event("allow-discard")));
  await expect(record).toBeEnabled();
  await expect(record).toBeFocused();
  expect(await page.evaluate(() => sessionStorage.getItem("micStarts"))).toBe("1");
});

test("typing starts in the answer field and Escape leaves the microphone closed", async ({
  page,
}) => {
  await start(page);
  const button = page.getByRole("button", { name: "Continue without recording" });
  await button.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("textbox", { name: /What you said/ })).toBeFocused();
  await page.keyboard.type("I would wait.");
  await page.keyboard.press("Escape");
  await expect(button).toBeFocused();
  expect(await page.evaluate(() => sessionStorage.getItem("micStarts"))).toBeNull();
});

test("dismissing the end dialog restores focus to the button that opened it", async ({ page }) => {
  await start(page);
  await press(page, "Start speaking");
  await press(page, "Done speaking");
  const end = page.getByRole("button", { name: "End practice" });
  await expect(end).toBeEnabled();
  await end.focus();
  await page.keyboard.press("Space");
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(end).toBeFocused();
  await expect(page.getByRole("button", { name: "Play answer" })).toBeVisible();
});

test("the follow-up shows its source beside the choice of question", async ({ page }) => {
  await start(page);
  for (const label of ["Start speaking", "Done speaking", "Ask a follow-up"])
    await press(page, label);
  const prepared = page.getByRole("button", { name: "Use a prepared question" });
  await expect(prepared).toHaveAccessibleDescription(/From your transcript.*checkout/);
  await prepared.click();
  await expect(page.getByText("Prepared follow-up")).toBeVisible();
  await expect(page.getByText(/From your transcript/)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Use my answer" })).toHaveAccessibleDescription(
    "Prepared follow-up",
  );
  await press(page, "Use my answer");
  await press(page, "Edit transcript");
  await page.getByLabel("What you said").fill("We should check whether the tests pass.");
  await press(page, "Use correction");
  await expect(prepared).toHaveAccessibleDescription(/From your answer.*test/);
  await expect(page.getByText(/From your transcript/)).toHaveCount(0);
});

test("a long reference in a typed answer fits beside its follow-up options", async ({ page }) => {
  await page.addInitScript(() =>
    localStorage.setItem("lisani.preferences.v1", JSON.stringify({ largeText: true })),
  );
  await page.setViewportSize({ width: 760, height: 580 });
  await start(page);
  await press(page, "Continue without recording");
  const answer = `Our reference is ${"MW04".repeat(18)}`;
  await page.getByRole("textbox").fill(answer);
  await press(page, "Continue");
  await press(page, "Ask a follow-up");
  await expect(page.getByText(answer, { exact: true })).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole("button", { name: "Use a prepared question" })).toBeInViewport();
  expect(
    await page.locator(".session").evaluate((view) => view.scrollWidth <= view.clientWidth),
  ).toBe(true);
});

test("a follow-up without captions keeps the meter and stop control together", async ({ page }) => {
  await page.addInitScript(() =>
    localStorage.setItem("lisani.preferences.v1", JSON.stringify({ english: false })),
  );
  await page.setViewportSize({ width: 760, height: 580 });
  await start(page);
  for (const label of ["Start speaking", "Done speaking", "Ask a follow-up"])
    await press(page, label);
  await expect(page.getByText("Prepared follow-up")).toBeVisible();
  const startButton = page.getByRole("button", { name: "Start speaking" });
  const original = await startButton.boundingBox();
  await startButton.click();
  await expect(page.getByRole("meter")).toBeInViewport({ ratio: 1 });
  expect(await page.getByRole("button", { name: "Done speaking" }).boundingBox()).toEqual(original);
  await expect(page.getByRole("button", { name: "Hide live transcript" })).toHaveCount(0);
  expect(await page.evaluate(() => sessionStorage.getItem("preview"))).toBeNull();
  const panel = await page.locator(".recorder").boundingBox();
  const status = await page.getByText("Speech detected").boundingBox();
  const title = await page.getByRole("heading", { level: 1 }).boundingBox();
  if (!panel || !status || !title) throw new Error("Missing follow-up controls");
  expect(panel.y - title.y - title.height).toBeLessThan(130);
  expect(panel.y + panel.height - status.y - status.height).toBeLessThan(30);
});

test("opening, showing and hiding captions keep the same controls in a small RTL window", async ({
  page,
}) => {
  await page.addInitScript(() =>
    localStorage.setItem("lisani.preferences.v1", JSON.stringify({ largeText: true })),
  );
  await page.emulateMedia({ colorScheme: "dark", reducedMotion: "no-preference" });
  await page.setViewportSize({ width: 760, height: 580 });
  await start(page, { delayed: "opening" });
  await page.evaluate(() => {
    document.documentElement.dir = "rtl";
    sessionStorage.setItem("longDraft", "Here is the last line.");
  });
  const question = page.getByRole("heading", { level: 1 });
  const prompt = await question.boundingBox();
  const record = page.getByRole("button", { name: "Start speaking" });
  const original = await record.boundingBox();
  await record.click();
  await expect(page.getByText("Connecting microphone…")).toBeVisible();
  expect(await record.boundingBox()).toEqual(original);
  await page.evaluate(() => window.dispatchEvent(new Event("allow-opening")));
  const done = page.getByRole("button", { name: "Done speaking" });
  const transcript = page.getByRole("log", { name: "Live transcript" });
  await expect(transcript).toBeInViewport({ ratio: 1 });
  const cancel = page.getByRole("button", { name: "Cancel recording" });
  await expect(cancel).toBeInViewport({ ratio: 1 });
  const box = await cancel.boundingBox();
  if (!original || !box) throw new Error("Missing recording controls");
  expect(box.x + box.width).toBeLessThan(original.x);
  expect(await done.boundingBox()).toEqual(original);
  await press(page, "Hide live transcript");
  await expect(transcript).toHaveCount(0);
  expect(await done.boundingBox()).toEqual(original);
  expect(await question.boundingBox()).toEqual(prompt);
  await press(page, "Show live transcript");
  await expect(transcript).toBeInViewport({ ratio: 1 });
  const { violations } = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  expect(
    violations.flatMap((issue) =>
      issue.nodes.map((node) => [issue.id, node.target, node.failureSummary]),
    ),
  ).toEqual([]);
});
