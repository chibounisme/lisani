import { expect, type Page, test } from "@playwright/test";
import { openDesktop, press } from "./desktop";

const sentence = "I’m calling about Tuesday’s visit. / Could we move it to Thursday / after two?";

async function openReading(page: Page, title = "Pace a sentence") {
  await openDesktop(page, { mac: true });
  await press(page, "Practice");
  await press(page, title);
}

async function say(page: Page, text: string) {
  await page.evaluate((value) => sessionStorage.setItem("readingDraft", value), text);
}

test("a marker follows the original, waits through a pause and leaves the microphone open", async ({
  page,
}) => {
  await page.clock.install();
  await openReading(page);
  await page.locator("html").evaluate((root) => root.setAttribute("dir", "rtl"));
  await press(page, "Show marks");
  const passage = page.getByRole("region", { name: "Reading passage" });
  await expect(passage).toHaveCSS("font-family", /Georgia/);
  const marker = passage.locator('[data-word="next"]');
  const count = page.getByRole("progressbar", { name: "Words matched" });
  await say(page, "I'm calling about");
  await press(page, "Start speaking");
  await expect(marker).toHaveText("Tuesday’s");
  await expect(passage.locator("[aria-hidden=true]").first()).toHaveText(sentence);
  await expect(page.getByRole("log")).toHaveCount(0);
  await expect(page.getByText("I'm calling about", { exact: true })).toHaveCount(0);
  await expect(count).toHaveAttribute("aria-valuenow", "3");
  await expect(count).toHaveAttribute("aria-valuemax", "13");
  const fraction = page.getByText("3 / 13", { exact: true });
  await expect(fraction).toHaveCSS("direction", "ltr");
  await expect(fraction).toHaveCSS("unicode-bidi", "isolate");
  await page.clock.runFor(16000);
  await expect(marker).toHaveText("Tuesday’s");
  await say(page, "I'm calling about visit could we");
  await expect(marker).toHaveText("move");
  await expect(count).toHaveAttribute("aria-valuenow", "6");
  await say(page, "I'm calling about Tuesday's visit could we");
  await expect(count).toHaveAttribute("aria-valuenow", "7");
  await say(page, sentence);
  await expect(count).toHaveAttribute("aria-valuenow", "13");
  await expect(marker).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Done speaking" })).toBeEnabled();
  await press(page, "Cancel recording");
  await expect(count).toHaveCount(0);
  await say(page, "");
  await press(page, "Start speaking");
  await expect(marker).toHaveText("I’m");
  await expect(count).toHaveAttribute("aria-valuenow", "0");
});

test("the final transcript replaces the draft and a correction retires its word matches", async ({
  page,
}) => {
  await openReading(page);
  await say(page, sentence);
  await page.evaluate(
    (value) => sessionStorage.setItem("finalReading", value),
    sentence.replace("Thursday", "Friday"),
  );
  await press(page, "Start speaking");
  const count = page.getByRole("progressbar", { name: "Words matched" });
  await expect(count).toHaveAttribute("aria-valuenow", "13");
  await press(page, "Done speaking");
  await expect(count).toHaveAttribute("aria-valuenow", "12");
  await expect(page.locator('[data-word="check"]')).toHaveText("Thursday");
  await expect(page.getByRole("heading", { name: "Listen back" })).toBeVisible();
  await page.getByText("Check transcript", { exact: true }).click();
  await expect(count).toHaveAttribute("aria-valuenow", "12");
  await press(page, "Edit transcript");
  await page.getByRole("dialog").getByRole("textbox").fill("I meant Tuesday.");
  await press(page, "Use correction");
  await expect(count).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Play answer" })).toBeVisible();
});

test("finishing transcription preserves an open correction and its focus", async ({ page }) => {
  await openDesktop(page, { delayed: "words" });
  await press(page, "Practice");
  await press(page, "Pace a sentence");
  await page.evaluate((value) => sessionStorage.setItem("finalReading", value), sentence);
  await press(page, "Start speaking");
  await press(page, "Done speaking");
  await expect(page.getByText("Transcribing on this device…")).toBeVisible();
  await press(page, "Enter what you said");
  const field = page.getByRole("dialog").getByRole("textbox");
  await field.fill("I said Friday.");
  await page.evaluate(() => window.dispatchEvent(new Event("finish-analysis")));
  await expect(page.locator(".reading-progress")).toHaveText("13 / 13 matched");
  await expect(field).toBeFocused();
  await expect(field).toHaveValue("I said Friday.");
  await press(page, "Use correction");
  await expect(page.getByText("I said Friday.", { exact: true })).toBeVisible();
  await expect(page.getByRole("progressbar")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Play answer" })).toBeVisible();
});

test("a long verse keeps the next phrase visible at the smallest size", async ({ page }) => {
  await page.setViewportSize({ width: 760, height: 580 });
  await openReading(page, "Read a verse");
  const prefix = "The last blue bus rolled out of town.\n".repeat(36);
  await press(page, "My own text");
  await page.getByLabel("Your passage").fill(`${prefix}Beneath the clock.`);
  await press(page, "Use my words");
  await say(page, prefix);
  await press(page, "Start speaking");
  const next = page.locator('[data-word="next"]');
  await expect(next).toHaveText("Beneath");
  await expect(next).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole("button", { name: "Done speaking" })).toBeInViewport({ ratio: 1 });
  await say(page, "The last");
  await expect(next).toHaveText("blue");
  await expect(next).toBeInViewport({ ratio: 1 });
  await say(page, `${prefix}Beneath the clock.`);
  await expect(next).toHaveCount(0);
  const last = page.locator('[data-word="heard"]').last();
  await expect(last).toHaveText("clock");
  await expect(last).toBeInViewport({ ratio: 1 });
  await press(page, "Cancel recording");
});

test("a second take compares word matches only on the same passage", async ({ page }) => {
  await openReading(page);
  await say(page, "I am calling");
  await page.evaluate(() => sessionStorage.setItem("finalReading", "I am calling"));
  await press(page, "Start speaking");
  await press(page, "Done speaking");
  await expect(page.getByText("2 / 13 matched")).toBeVisible();
  await expect(page.locator(".review-actions button")).toHaveText(["Try another rhythm", "Finish"]);
  await expect(page.getByText("Check against the task")).toHaveCount(0);
  await press(page, "Try another rhythm");
  await page.evaluate((value) => sessionStorage.setItem("finalReading", value), sentence);
  await press(page, "Start speaking");
  await press(page, "Done speaking");
  await expect(page.getByText("13 / 13 matched")).toBeVisible();
  await expect(page.getByText("2 last time")).toBeVisible();
  await expect(page.getByRole("button", { name: "Try a test" })).toBeVisible();
  await press(page, "1 · Request");
  await expect(page.getByText(/last time/)).toHaveCount(0);
});

test("a late preview after cancellation cannot mark a new take", async ({ page }) => {
  await openDesktop(page, { delayed: "live" });
  await press(page, "Practice");
  await press(page, "Pace a sentence");
  await press(page, "Start speaking");
  await expect.poll(() => page.evaluate(() => sessionStorage.getItem("preview"))).toBe("1");
  await press(page, "Cancel recording");
  await say(page, "I'm calling");
  await press(page, "Start speaking");
  const marker = page.locator('[data-word="next"]');
  await expect(marker).toHaveText("about");
  await page.evaluate(() => window.dispatchEvent(new Event("finish-preview")));
  await expect(marker).toHaveText("about");
});

test("non-English text and a typed answer keep the passage free of recognition marks", async ({
  page,
}) => {
  await openReading(page);
  await press(page, "My own text");
  await page.getByLabel("Your passage").fill("هنا بيتنا / قرب البحر");
  await press(page, "Use my words");
  await press(page, "Start speaking");
  await expect(page.getByRole("meter")).toBeVisible();
  await expect(page.getByRole("progressbar")).toHaveCount(0);
  await expect(page.getByRole("log")).toHaveCount(0);
  await press(page, "Cancel recording");
  await press(page, "Continue without recording");
  await page.getByRole("dialog").getByRole("textbox").fill("هنا بيتنا قرب البحر");
  await press(page, "Continue");
  await expect(page.getByText("هنا بيتنا قرب البحر")).toBeVisible();
  await expect(page.getByRole("progressbar")).toHaveCount(0);
});

test("a mixed-script transcript stays out of live, final and previous word counts", async ({
  page,
}) => {
  await openReading(page);
  const mixed = "I’m calling هنا";
  await say(page, "I’m calling");
  await press(page, "Start speaking");
  const count = page.getByRole("progressbar", { name: "Words matched" });
  await expect(count).toHaveAttribute("aria-valuenow", "2");
  await say(page, mixed);
  await expect(count).toHaveCount(0);
  await expect(page.locator("[data-word]")).toHaveCount(0);
  await say(page, "I’m calling about");
  await expect(count).toHaveAttribute("aria-valuenow", "3");
  await page.evaluate((value) => sessionStorage.setItem("finalReading", value), mixed);
  await press(page, "Done speaking");
  await page.getByText("Check transcript", { exact: true }).click();
  await expect(page.getByText(mixed, { exact: true })).toBeVisible();
  await expect(count).toHaveCount(0);
  await press(page, "Try another rhythm");
  await page.evaluate((value) => sessionStorage.setItem("finalReading", value), sentence);
  await press(page, "Start speaking");
  await press(page, "Done speaking");
  await expect(page.getByText("13 / 13 matched")).toBeVisible();
  await expect(page.getByText(/last time/)).toHaveCount(0);
});
