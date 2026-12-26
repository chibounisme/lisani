import { expect, type Page } from "@playwright/test";
import type { request } from "../../src/insights/review/requests";
import type { Call, Outline } from "../../src/records/call";
import { stored } from "./features";

export function list(page: Page) {
  return page.evaluate(async () => (await window.archive("archive_list")) as Outline[]);
}
export async function latest(page: Page) {
  const [first] = await list(page);
  if (!first) throw new Error("Missing conversation");
  return page.evaluate(
    async (id) => (await window.archive("archive_open", { id })) as Call,
    first.id,
  );
}
export async function requests(page: Page) {
  return JSON.parse((await stored(page, "reviewRequests")) ?? "[]") as ReturnType<typeof request>[];
}
export async function set(page: Page, key: string, value = "yes") {
  await page.evaluate(
    ([name, text]) => sessionStorage.setItem(name as string, text as string),
    [key, value],
  );
}
export async function settle(page: Page, state = "complete") {
  await expect.poll(async () => (await list(page))[0]?.result?.state).toBe(state);
  return latest(page);
}
export async function yourTurn(page: Page, index = 0) {
  await page.locator('.exchange[data-speaker="you"] .spoken').nth(index).click();
  await expect(page.locator(".moment")).toBeVisible();
}
export async function reopen(page: Page) {
  await page.reload();
  await page.locator(".nav-progress").click();
  await page.locator(".library-open").first().click();
  await expect(page.locator(".conversation-timeline")).toBeVisible();
}
