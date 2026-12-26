import { expect, type Page, test } from "@playwright/test";
import { begin, hangUp, ready, reply } from "../support/conversation";
import { press } from "../support/desktop";
import { stored } from "../support/features";
import { yourTurn } from "../support/sessions";

async function switchTheme(page: Page, colorScheme: "light" | "dark") {
  const root = page.locator("html");
  const color = () => root.evaluate((el) => getComputedStyle(el).getPropertyValue("--color-paper"));
  const before = await color();
  await page.emulateMedia({ colorScheme });
  await expect(root).toHaveAttribute("data-theme", colorScheme);
  expect(await color()).not.toBe(before);
}

test("system appearance changes preserve the scenario, call, review and private reflection", async ({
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
  await yourTurn(page);
  await switchTheme(page, "dark");
  await expect(page.locator(".moment-source .quotation")).toContainText(/checkout is broken/);
  await press(page, "Private reflection");
  const note = page.getByLabel("Private note");
  await note.fill("I want to ask earlier next time.");
  const comfort = page.getByRole("button", { name: "It varied" });
  await comfort.click();
  await switchTheme(page, "light");
  await expect(note).toHaveValue("I want to ask earlier next time.");
  await expect(comfort).toHaveAttribute("aria-pressed", "true");
  await press(page, "Save changes");
  await expect(page.locator(".moment-source .quotation")).toContainText(/checkout is broken/);
  await press(page, "Conversation");
  await press(page, "Practice");
  await expect(option).toBeChecked();
  expect(await stored(page, "conversationStarts")).toBe("1");
  expect(await stored(page, "micStarts")).toBe("1");
});
