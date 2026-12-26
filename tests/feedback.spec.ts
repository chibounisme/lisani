import { expect, type Page, test } from "@playwright/test";
import { begin, hangUp, ready, reply } from "./conversation";
import { press } from "./desktop";
import { command, stored } from "./features";

test("ending a call requests feedback once even when automatic review is off", async ({ page }) => {
  await ready(page, { review: false }, { speech: "unavailable" });
  await begin(page);
  const end = page.getByRole("button", { name: "End call" });
  await expect(end).toHaveText("End call");
  await reply(page);
  await expect(page.getByRole("button", { name: /feedback/i })).toHaveCount(0);
  await expect(page.getByRole("main")).not.toContainText(/extra paid reply/i);
  await press(page, "Record");
  await expect(end).toBeDisabled();
  await page.keyboard.press("Escape");
  await expect(end).toBeEnabled();
  expect(await stored(page, "conversationReplies")).toBe("2");
  await end.click();
  const prompt = page.getByRole("dialog", { name: "End this call?" });
  await expect(prompt).toContainText("OpenAI may charge for feedback");
  await expect(prompt.getByRole("button", { name: "Cancel" })).toBeFocused();
  await press(page, "Cancel");
  await expect(end).toBeFocused();
  expect(await stored(page, "conversationReplies")).toBe("2");
  expect(await stored(page, "conversationEnds")).toBeNull();
  await hangUp(page);
  await expect(page.getByRole("heading", { name: "Save practice" })).toBeVisible();
  expect(await stored(page, "conversationTurn")).toBe(JSON.stringify({ kind: "feedback" }));
  await press(page, "Back to review");
  await expect(page.getByRole("region", { name: "Partner feedback" })).toContainText(
    "Try offering a specific time.",
  );
  await expect(page.getByRole("button", { name: /Go to answer/ })).toHaveCount(0);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(await stored(page, "conversationStarts")).toBe("1");
  expect(await stored(page, "conversationReplies")).toBe("3");
  expect(await stored(page, "conversationState")).toBe("ended");
  expect(await stored(page, "transcribed")).toBeNull();
  await press(page, "Answers");
  await press(page, "Play answer");
  await expect(page.getByRole("button", { name: "Pause playback" })).toBeVisible();
});

test("Escape asks before ending a call and a second Escape keeps it open", async ({ page }) => {
  await ready(page);
  await begin(page);
  await reply(page);
  await page.keyboard.press("Escape");
  const prompt = page.getByRole("dialog", { name: "End this call?" });
  await expect(prompt).toBeVisible();
  await expect(prompt.getByRole("button", { name: "Cancel" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(prompt).toBeHidden();
  await expect(page.getByRole("button", { name: "End call" })).toBeFocused();
  expect(await stored(page, "conversationReplies")).toBe("2");
  expect(await stored(page, "conversationEnds")).toBeNull();
  await page.keyboard.press("Escape");
  await prompt.getByRole("button", { name: "Get feedback" }).click();
  await expect(page.getByRole("region", { name: "Partner feedback" })).toBeVisible();
  expect(await stored(page, "conversationReplies")).toBe("3");
});

test("a reply arriving during confirmation cannot add a paid feedback request", async ({
  page,
}) => {
  await ready(page);
  await begin(page);
  await page.evaluate(() => sessionStorage.setItem("conversationDelay", "audio"));
  await press(page, "Record");
  await press(page, "Send");
  await expect.poll(() => stored(page, "conversationReplies")).toBe("2");
  await press(page, "End call");
  const prompt = page.getByRole("dialog");
  await expect(prompt).toContainText("without asking for feedback");
  await page.evaluate(() => window.dispatchEvent(new Event("conversation-continue")));
  await expect(page.locator("main h1")).toContainText("Thursday");
  await expect(prompt).toContainText("without asking for feedback");
  await prompt.getByRole("button", { name: "End call" }).click();
  await expect(page.getByRole("button", { name: "Play answer" })).toBeVisible();
  expect(await stored(page, "conversationReplies")).toBe("2");
});

for (const preference of [true, false]) {
  test(`closing the window while feedback arrives keeps the quit choice with review ${preference ? "on" : "off"}`, async ({
    page,
  }) => {
    await ready(page, { review: preference });
    await begin(page);
    await reply(page);
    await page.evaluate(() => sessionStorage.setItem("conversationDelay", "feedback"));
    await hangUp(page);
    await expect(page.getByText("Getting your feedback…")).toBeVisible();
    await command(page, "quit");
    const quit = page.getByRole("dialog", { name: "Quit Lisani?" });
    await expect(quit).toBeVisible();
    await page.evaluate(() => window.dispatchEvent(new Event("conversation-continue")));
    await expect(page.locator("main h1:visible")).toHaveText(
      preference ? "Review" : "Save practice",
    );
    await expect(quit).toBeVisible();
    if (preference) {
      await press(page, "Cancel");
      await expect(page.getByRole("region", { name: "Partner feedback" })).toBeVisible();
      expect(await stored(page, "studio")).toBe("busy");
    } else {
      await press(page, "Quit");
      await expect.poll(() => stored(page, "studio")).toBe("quit");
    }
    expect(await stored(page, "conversationReplies")).toBe("3");
  });
}

for (const reason of ["offline", "interrupted"] as const) {
  test(`ending an ${reason} call keeps local review without feedback`, async ({
    page,
    context,
  }) => {
    await ready(page);
    await begin(page);
    await reply(page);
    if (reason === "offline") {
      await context.setOffline(true);
      await expect(page.getByText("Reconnect to reply.")).toBeVisible();
    } else {
      await page.evaluate(() => sessionStorage.setItem("conversationDelay", "speech"));
      await press(page, "Record");
      await press(page, "Send");
      await expect(page.getByText("Speaking")).toBeVisible();
    }
    await hangUp(page);
    await expect(page.getByRole("heading", { name: "Review", exact: true })).toBeVisible();
    if (reason === "interrupted")
      await page.evaluate(() => window.dispatchEvent(new Event("conversation-continue")));
    await expect(page.getByRole("region", { name: "Whole conversation" })).toContainText(
      "1 answer",
    );
    await expect(page.getByRole("region", { name: "Partner feedback" })).toHaveCount(0);
    expect(await stored(page, "conversationReplies")).toBe(reason === "offline" ? "2" : "3");
  });
}

async function changePartner(page: Page) {
  await ready(page);
  await begin(page);
  await reply(page);
  await press(page, "Call settings");

  await page.getByLabel("Voice", { exact: true }).selectOption("gleam");
  await press(page, "Start again");
  await expect(page.getByRole("heading", { name: /Tuesday/ })).toBeVisible();
}

test("the new partner cannot assess answers from the previous call", async ({ page }) => {
  await changePartner(page);
  await hangUp(page);
  await expect(page.getByRole("button", { name: "Play answer" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Partner feedback" })).toHaveCount(0);
  expect(await stored(page, "conversationReplies")).toBe("3");
});

test("the new partner assesses only its own exchange", async ({ page }) => {
  await changePartner(page);
  await press(page, "Record");
  await press(page, "Send");
  await expect(page.getByRole("button", { name: "Record" })).toBeEnabled();
  await hangUp(page);
  await expect(page.getByRole("heading", { name: "Suggestion" })).toBeVisible();
  expect(await stored(page, "conversationStarts")).toBe("2");
  expect(await stored(page, "conversationReplies")).toBe("5");
  await press(page, "Answers");
  await press(page, "Answer 1");
  await expect(page.getByRole("heading", { name: "Suggestion" })).toHaveCount(0);
  await press(page, "Edit");
  await page.getByLabel("What you said").fill("Our first meeting was on Wednesday.");
  await press(page, "Save changes");
  await press(page, "Answer 2");
  await press(page, "Feedback");
  await expect(page.getByRole("heading", { name: "Suggestion" })).toBeVisible();
  await press(page, "Answers");
  await press(page, "Edit");
  await page.getByLabel("What you said").fill("Actually, I can’t publish it.");
  await press(page, "Save changes");
  await expect(page.getByRole("heading", { name: "Suggestion" })).toHaveCount(0);
  expect(await stored(page, "conversationReplies")).toBe("5");
});

for (const action of ["stop", "escape", "fail"] as const) {
  test(`${action} feedback preserves review without another request`, async ({ page }) => {
    await ready(page);
    await begin(page);
    await reply(page);
    await page.evaluate(
      (key) => sessionStorage.setItem(key, "feedback"),
      action === "fail" ? "conversationFailure" : "conversationDelay",
    );
    await hangUp(page);
    if (action !== "fail") {
      await expect(page.getByText("Getting your feedback…")).toBeVisible();
      if (action === "stop") await press(page, "Skip");
      else await page.keyboard.press("Escape");
      await page.evaluate(() => window.dispatchEvent(new Event("conversation-continue")));
    } else {
      await expect(page.getByRole("alert")).toContainText("couldn’t get feedback");
    }
    await expect(page.getByRole("heading", { name: "Review", exact: true })).toBeVisible();
    await expect(page.getByRole("region", { name: "Partner feedback" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Play answer" })).toBeVisible();
    expect(await stored(page, "conversationReplies")).toBe("3");
  });
}
