import { expect, test } from "@playwright/test";
import { begin, ready } from "./conversation";
import { press } from "./desktop";
import { stored } from "./features";

test("a manual turn keeps the mic local, waits for Done and leaves coaching until review", async ({
  page,
}) => {
  await ready(page, {}, { model: "missing" });
  await expect(page.getByRole("button", { name: "OpenAI settings", exact: true })).toBeVisible();
  expect(await stored(page, "conversationStarts")).toBeNull();
  await begin(page);
  expect(await stored(page, "micStarts")).toBeNull();
  expect(await stored(page, "conversationPreview")).toBe("no");
  await press(page, "Start speaking");
  await expect(page.getByRole("meter")).toBeVisible();
  await page.keyboard.press("Escape");
  expect(await stored(page, "conversationReplies")).toBe("1");
  await press(page, "Start speaking");
  await press(page, "Done speaking");
  await expect(
    page.getByRole("heading", { name: "What time on Thursday works for you?" }),
  ).toBeVisible();
  expect(await stored(page, "conversationTurn")).toBe(JSON.stringify({ kind: "audio", id: 1 }));
  expect(await stored(page, "request_coaching")).toBeNull();
  await expect(page.getByText("Timing and delivery")).toHaveCount(0);
  await press(page, "End conversation");
  await expect(page.getByRole("heading", { name: "Review" })).toBeVisible();
  await press(page, "Play answer");
  await press(page, "Finish");
  await press(page, "Save and finish");
  await press(page, "Progress");
  await expect(page.getByRole("button", { name: /Ship or wait/ })).toBeVisible();
});

test("text model only receives words the speaker accepts", async ({ page }) => {
  await ready(page, { openai: "gpt-6-luna" });
  await begin(page);
  await press(page, "Start speaking");
  await press(page, "Done speaking");
  const input = page.getByLabel("Your reply");
  await expect(input).toHaveValue(/checkout is broken/);
  expect(await stored(page, "conversationReplies")).toBe("1");
  await input.fill("Tuesday works. Actually, Thursday.");
  await press(page, "Send reply");
  await expect(page.getByRole("heading", { name: /Thursday/ })).toBeVisible();
  expect(await stored(page, "conversationTurn")).toBe(
    JSON.stringify({ kind: "text", text: "Tuesday works. Actually, Thursday." }),
  );
  await press(page, "End conversation");
  await expect(page.getByText("Tuesday works. Actually, Thursday.")).toBeVisible();
  await expect(page.getByText(/checkout is broken/)).toHaveCount(0);
});

test("stopping a streamed answer ignores late output and makes the next partner start clean", async ({
  page,
}) => {
  await ready(page);
  await page.evaluate(() => sessionStorage.setItem("conversationDelay", "speech"));
  await press(page, "Start conversation");
  await expect(page.getByText("Partner speaking…")).toBeVisible();
  await press(page, "Stop reply");
  await expect(page.getByRole("button", { name: "Start conversation" })).toBeEnabled();
  await page.evaluate(() => {
    sessionStorage.removeItem("conversationDelay");
    sessionStorage.setItem("conversationText", "Can you meet at four?");
  });
  await press(page, "Start conversation");
  await expect(page.getByRole("heading", { name: "Can you meet at four?" })).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new Event("conversation-continue")));
  await expect(page.getByRole("heading", { name: "Can you meet at four?" })).toBeVisible();
  expect(await stored(page, "conversationStarts")).toBe("2");
});

test("an unreachable partner neither retries nor selects another provider", async ({ page }) => {
  await ready(page);
  await page.evaluate(() => sessionStorage.setItem("conversationFailure", "opening"));
  await press(page, "Start conversation");
  await expect(page.getByRole("alert")).toContainText("could not reply");
  expect(await stored(page, "conversationReplies")).toBe("1");
  expect(await stored(page, "local_voice_status")).toBeNull();
  await press(page, "Back to setup");
  await expect(page.getByRole("button", { name: "OpenAI settings", exact: true })).toBeVisible();
  await press(page, "End practice");
  expect(await stored(page, "studio")).toBe("idle");
});

test("a silent take can be redone without sharing anything", async ({ page }) => {
  await ready(page);
  await begin(page);
  await page.evaluate(() => sessionStorage.setItem("noSpeech", "yes"));
  await press(page, "Start speaking");
  await press(page, "Done speaking");
  await expect(page.getByRole("alert")).toContainText("Nothing sent");
  expect(await stored(page, "conversationReplies")).toBe("1");
  await page.evaluate(() => sessionStorage.removeItem("noSpeech"));
  await press(page, "Start speaking");
  await press(page, "Done speaking");
  await expect(page.getByRole("heading", { name: /Thursday/ })).toBeVisible();
});
