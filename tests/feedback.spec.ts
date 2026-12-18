import { expect, test } from "@playwright/test";
import { begin, ready, reply } from "./conversation";
import { press } from "./desktop";
import { stored } from "./features";

test("feedback is one final turn with the active partner, even without captions or automatic review", async ({
  page,
}) => {
  await ready(page, { review: false }, { speech: "unavailable" });
  await begin(page);
  const offer = page.getByRole("button", { name: "End with feedback" });
  await expect(offer).toHaveCount(0);
  await reply(page);
  await expect(offer).toHaveAccessibleDescription(
    "One extra paid reply · Reviews this conversation",
  );
  await press(page, "Start speaking");
  await expect(offer).toHaveCount(0);
  await page.keyboard.press("Escape");
  await offer.click();
  await expect(page.getByRole("region", { name: "Partner feedback" })).toContainText(
    "Try offering a specific time.",
  );
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(await stored(page, "conversationStarts")).toBe("1");
  expect(await stored(page, "conversationReplies")).toBe("3");
  expect(await stored(page, "conversationTurn")).toBe(JSON.stringify({ kind: "feedback" }));
  expect(await stored(page, "conversationState")).toBe("ended");
  expect(await stored(page, "transcribed")).toBeNull();
  await press(page, "Play answer");
  await expect(page.getByRole("button", { name: "Pause playback" })).toBeVisible();
});

test("ordinary ending makes no feedback request", async ({ page }) => {
  await ready(page);
  await begin(page);
  await reply(page);
  await press(page, "End conversation");
  await expect(page.getByRole("heading", { name: "Review" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Partner feedback" })).toHaveCount(0);
  expect(await stored(page, "conversationReplies")).toBe("2");
});

test("a new partner needs its own answer before feedback", async ({ page }) => {
  await ready(page);
  await begin(page);
  await reply(page);
  await press(page, "OpenAI settings");
  await page.getByLabel("Conversation model").selectOption("gpt-6-luna");
  await press(page, "Start conversation");
  await expect(page.getByRole("heading", { name: /Tuesday/ })).toBeVisible();
  await expect(page.getByRole("button", { name: "End with feedback" })).toHaveCount(0);
  await press(page, "Start speaking");
  await press(page, "Done speaking");
  await press(page, "Send transcript");
  await press(page, "End with feedback");
  await expect(page.getByRole("heading", { name: "Try this next" })).toBeVisible();
  expect(await stored(page, "conversationStarts")).toBe("2");
  expect(await stored(page, "conversationReplies")).toBe("5");
  await press(page, "Answer 1");
  await expect(page.getByRole("heading", { name: "Try this next" })).toHaveCount(0);
  await press(page, "Edit transcript");
  await page.getByLabel("What you said").fill("Our first meeting was on Wednesday.");
  await press(page, "Use correction");
  await press(page, "Answer 2");
  await expect(page.getByRole("heading", { name: "Try this next" })).toBeVisible();
  await press(page, "Edit transcript");
  await page.getByLabel("What you said").fill("Actually, I can’t publish it.");
  await press(page, "Use correction");
  await expect(page.getByRole("heading", { name: "Try this next" })).toHaveCount(0);
});

for (const action of ["stop", "fail"] as const) {
  test(`${action} feedback preserves review without another request`, async ({ page }) => {
    await ready(page);
    await begin(page);
    await reply(page);
    await page.evaluate(
      (key) => sessionStorage.setItem(key, "feedback"),
      action === "stop" ? "conversationDelay" : "conversationFailure",
    );
    await press(page, "End with feedback");
    if (action === "stop") {
      await expect(page.getByText("Waiting for feedback…")).toBeVisible();
      await press(page, "Stop waiting");
      await page.evaluate(() => window.dispatchEvent(new Event("conversation-continue")));
    } else {
      await expect(page.getByRole("alert")).toContainText("couldn’t give feedback");
    }
    await expect(page.getByRole("heading", { name: "Review" })).toBeVisible();
    await expect(page.getByRole("region", { name: "Partner feedback" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Play answer" })).toBeVisible();
    expect(await stored(page, "conversationReplies")).toBe("3");
  });
}
