import { expect, type Page, test } from "@playwright/test";
import { begin, hangUp, ready, reply } from "./conversation";
import { press } from "./desktop";
import { stored } from "./features";

async function switchTheme(page: Page, colorScheme: "light" | "dark") {
  const root = page.locator("html");
  const color = () => root.evaluate((el) => getComputedStyle(el).getPropertyValue("--color-paper"));
  const before = await color();
  await page.emulateMedia({ colorScheme });
  await expect(root).toHaveAttribute("data-theme", colorScheme);
  expect(await color()).not.toBe(before);
}

test("system appearance changes preserve the scenario, call, review and save choices", async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: "light" });
  await ready(page);
  const option = page.getByRole("radio", { name: "Ask your manager for more time" });
  const start = page.getByRole("button", { name: "Start", exact: true });
  const position = await start.boundingBox();
  await switchTheme(page, "dark");
  await expect(option).toBeChecked();
  expect(await start.boundingBox()).toEqual(position);
  await begin(page);
  await expect(page.getByRole("meter")).toBeVisible();
  await switchTheme(page, "light");
  expect(await stored(page, "micStarts")).toBe("1");
  await reply(page);
  await hangUp(page);
  await press(page, "Answers");
  await switchTheme(page, "dark");
  await expect(page.getByRole("button", { name: "Answers", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(page.getByText(/checkout is broken/)).toBeVisible();
  await press(page, "Finish");
  const transcript = page.getByLabel("Transcript", { exact: true });
  await transcript.check();
  await switchTheme(page, "light");
  await expect(transcript).toBeChecked();
  await press(page, "Save");
  await expect(option).toBeChecked();
  expect(await stored(page, "conversationStarts")).toBe("1");
  expect(await stored(page, "micStarts")).toBe("1");
});
