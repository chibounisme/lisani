import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { luna } from "../../src/records/call";
import { example, seed } from "../fixtures/stats";
import { press } from "../support/desktop";
import { enlargeText, stored } from "../support/features";

test("one insight at a time links to the right example and keeps the expanded comparison on return", async ({
  page,
}) => {
  await page.setViewportSize({ width: 820, height: 580 });
  const earlier = example(0, {}, luna);
  await seed(page, [
    earlier,
    example(1),
    example(2),
    example(3),
    example(4, { status: "partial" }),
    example(5, { language: "Mixed" }),
    example(6, { parentId: "case-3" }),
    example(7, { language: "French" }),
  ]);
  await press(page, "Stats");
  await expect(page.getByText("You met your goal in 2 of 3 calls.")).toBeVisible();
  await expect(page.getByText(/3 of 4 matching calls/)).toBeVisible();
  await expect(page.getByText("Goal not met")).toBeVisible();
  const reviewer = page.getByRole("combobox", { name: "Compare calls reviewed by" });
  await reviewer.selectOption({ label: "GPT-6 Luna" });
  await expect(page.getByText("One example so far")).toBeVisible();
  await expect(page.locator(".library-examples button")).toHaveAttribute(
    "data-entry",
    "call-case-0",
  );
  await press(page, "Clarity");
  await expect(reviewer).toHaveValue(`${luna}/2`);
  await expect(page.getByText("Partly clear")).toHaveCount(0);
  await reviewer.selectOption({ label: "GPT-6.3 Astra" });
  await press(page, "Your goal");
  await expect(page.getByText("Partly clear")).toHaveCount(0);
  await press(page, "Clarity");
  await expect(page.getByText("Partly clear")).toBeVisible();
  await press(page, "Show all calls");
  const counterexample = page.locator('[data-entry="call-case-2"]:visible');
  await expect(counterexample).toContainText("0:05");
  await counterexample.click();
  await expect(page.getByRole("slider", { name: "Playback position" })).toHaveValue("5000");
  await expect(page.locator(".moment-source .quotation")).toHaveText("The usual size, please.");
  await expect(page.locator(".moment-source .quote-source")).toContainText(
    "I still need a size. Do you mean small or large?",
  );
  await press(page, "Conversation");
  await press(page, "Back to stats");
  await expect(counterexample).toBeFocused();
  await expect(page.getByRole("button", { name: "Clarity" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(page.getByRole("button", { name: "Show fewer calls" })).toBeVisible();
  await press(page, "Delivery");
  await expect(page.getByRole("combobox", { name: "What to measure" })).toHaveValue("delivery");
  await expect(reviewer).toHaveCount(0);
  await expect(page.getByText("Your median was 5.0 pauses per minute.")).toBeVisible();
  await expect(page.getByText(/4 of 4 matching calls/)).toBeVisible();
  await expect(page.getByText("0.0 pauses/min", { exact: true })).toBeVisible();
  await press(page, "My experience");
  await expect(page.getByText("Speaking felt comfortable in 3 of 4 calls.")).toBeVisible();
  await page
    .getByRole("combobox", { name: "Scenario and spoken language" })
    .selectOption({ label: "Order a coffee · French" });
  await expect(page.getByText("One example so far")).toBeVisible();
  await expect(page.getByText(/3 of 4 calls/)).toHaveCount(0);
  expect(await stored(page, "review_call")).toBeNull();
});

test("deleting an original removes its retry and recomputes stats, including after restart", async ({
  page,
}) => {
  await seed(page, [example(1), example(2), example(3, { parentId: "case-2" })]);
  await press(page, "Stats");
  await expect(page.getByText(/1 of 2 calls/)).toBeVisible();
  await press(page, "View history");
  const rows = page.locator(".library-open");
  await expect(rows).toHaveCount(3);
  await expect(rows.first()).toContainText("Retry");
  const remove = page.locator('.library-row:has([data-entry="call-case-2"]) .library-remove');
  await remove.click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("linked retries");
  await expect(dialog).toContainText("Usage history stays here.");
  await page.keyboard.press("Escape");
  await expect(remove).toBeFocused();
  await expect(rows).toHaveCount(3);
  await page.evaluate(() => sessionStorage.setItem("archiveFailure", "archive_remove"));
  await remove.click();
  await press(page, "Delete call");
  await expect(dialog.getByRole("alert")).toBeVisible();
  await expect(rows).toHaveCount(3);
  await page.evaluate(() => sessionStorage.removeItem("archiveFailure"));
  await press(page, "Delete call");
  await expect(rows).toHaveCount(1);
  await press(page, "Stats");
  await expect(page.getByText("One example so far")).toBeVisible();
  await page.reload();
  await press(page, "History");
  await expect(rows).toHaveCount(1);
  await expect(rows).toHaveAttribute("data-entry", "call-case-1");
  await press(page, "Clear history");
  await press(page, "Delete all practices");
  await expect(page.getByText("No saved practices yet")).toBeVisible();
  await press(page, "Stats");
  await expect(page.getByText("Practise a scenario twice to compare calls")).toBeVisible();
});

test("Arabic comparisons fit a narrow window and let keyboard users reach older calls", async ({
  page,
}) => {
  await page.setViewportSize({ width: 620, height: 585 });
  await page.emulateMedia({ colorScheme: "dark" });
  const first = example(0, {}, luna);
  await seed(page, [first, example(1), example(2), example(3)]);
  await press(page, "Settings");
  await page.getByRole("combobox", { name: "App language" }).selectOption("ar");
  await press(page, "الإحصاءات");
  await enlargeText(page);
  await expect(page.getByText(/حقّقت هدفك في 2 من أصل 3/)).toBeVisible();
  await expect(page.getByRole("option", { name: "طلب قهوة · الإنجليزية" })).toHaveCount(1);
  const reviewer = page.getByRole("combobox", { name: "نموذج المراجعة للمقارنة" });
  await reviewer.selectOption({ label: "GPT-6 Luna" });
  await expect(page.getByText("مثال واحد حتى الآن")).toBeVisible();
  await reviewer.selectOption({ label: "GPT-6.3 Astra" });
  const active = page.getByRole("button", { name: "تحقيق الهدف" });
  await active.focus();
  await page.keyboard.press("ArrowLeft");
  const clarity = page.getByRole("button", { name: "الوضوح" });
  await expect(clarity).toBeFocused();
  await expect(clarity).toHaveAttribute("aria-pressed", "true");
  await press(page, "عرض كل المكالمات");
  await expect(page.locator(".library-examples li")).toHaveCount(3);
  await page.locator("html").evaluate((node) => {
    node.style.fontSize = "28px";
  });
  const overflow = await page
    .locator(
      "main,.library,.library-stats,.library-examples,.library-examples button,.library-stats .segments",
    )
    .evaluateAll((nodes) => nodes.some((node) => node.scrollWidth > node.clientWidth + 1));
  expect(overflow).toBe(false);
  const { violations } = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  expect(violations.map((v) => v.id)).toEqual([]);
});

test("unfinished reviews are identifiable in History and personal answers stay private by default", async ({
  page,
}) => {
  const calls = [example(1), example(2)];
  for (const call of calls) {
    if (call.review) call.review.state = "failed";
    call.measured = [];
  }
  await seed(page, calls);
  await press(page, "History");
  await expect(page.locator(".library-open").filter({ hasText: "Review incomplete" })).toHaveCount(
    2,
  );
  await press(page, "Stats");
  await expect(page.getByText("No examples yet")).toBeVisible();
  await expect(page.getByText(/Speaking felt/)).toHaveCount(0);
  await press(page, "My experience");
  await expect(page.getByText("Speaking felt comfortable in 1 of 2 calls.")).toBeVisible();
  await press(page, "Settings");
  await page.getByRole("combobox", { name: "App language" }).selectOption("ar");
  await press(page, "السجل");
  await expect(page.locator(".library-open").filter({ hasText: "مراجعة غير مكتملة" })).toHaveCount(
    2,
  );
});

test("disputing an outcome keeps the same comparison even when another has more calls", async ({
  page,
}) => {
  await seed(page, [example(1), example(2)]);
  await press(page, "Stats");
  await expect(page.getByRole("button", { name: "Your goal" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await page.locator('[data-entry="call-case-2"]:visible').click();
  await press(page, "Call details");
  await page
    .locator(".verdict")
    .filter({ hasText: "Your goal" })
    .getByRole("button", { name: "I disagree" })
    .click();
  await press(page, "Done");
  await press(page, "Conversation");
  await press(page, "Back to stats");
  await expect(page.getByRole("button", { name: "Your goal" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(page.getByText("One example so far")).toBeVisible();
  await expect(page.locator(".library-examples li")).toHaveCount(1);
  await expect(page.locator(".library-examples button")).toHaveAttribute(
    "data-entry",
    "call-case-1",
  );
});
