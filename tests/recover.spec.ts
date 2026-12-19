import { expect, test } from "@playwright/test";
import { begin, ready, reply, review } from "./conversation";
import { press } from "./desktop";

test("canceling a correction restores the GPT-Live transcript and phrase links", async ({
  page,
}) => {
  await review(page);
  await press(page, "Edit transcript");
  const draft = page.getByLabel("What you said");
  await draft.fill("Please keep this draft.");
  await press(page, "Cancel");
  await expect(page.getByRole("button", { name: "Edit transcript" })).toBeFocused();
  await expect(page.getByText(/checkout is broken/)).toBeVisible();
  await press(page, "Timing and delivery");
  await expect(page.getByRole("button", { name: /Phrase 1/ })).toBeVisible();
});

test("a late input event cannot replace a correction after the peer closes", async ({ page }) => {
  await ready(page);
  await page.evaluate(() => {
    const peer = RTCPeerConnection.prototype;
    const create = peer.createDataChannel;
    peer.createDataChannel = function (...args) {
      const channel = create.apply(this, args);
      window.addEventListener(
        "late-input",
        () => {
          const data = JSON.stringify({
            type: "session.input_transcript.delta",
            delta: "Late words",
            start_ms: 0,
            end_ms: 1600,
          });
          channel.onmessage?.call(channel, new MessageEvent("message", { data }));
        },
        { once: true },
      );
      return channel;
    };
  });
  await begin(page);
  await reply(page);
  await press(page, "End conversation");
  await press(page, "Edit transcript");
  const sentence = "I need to check the return policy.";
  await page.getByLabel("What you said").fill(sentence);
  await press(page, "Use correction");
  await page.evaluate(() => window.dispatchEvent(new Event("late-input")));
  await expect(page.getByText("Late words")).toHaveCount(0);
  await expect(page.getByText(sentence)).toBeVisible();
  await expect(page.getByText(/checkout is broken/)).toHaveCount(0);
  await press(page, "Timing and delivery");
  await expect(page.getByRole("button", { name: /Phrase 1/ })).toHaveCount(0);
  await press(page, "Finish");
  await expect(page.getByRole("button", { name: "Save and finish" })).toBeEnabled();
});

for (const transcript of ["empty", "unavailable"] as const) {
  test(`an ${transcript} transcript still allows replay and manual correction`, async ({
    page,
  }) => {
    await review(page, { transcript });
    await expect(page.getByText(/Couldn’t make out/)).toBeVisible();
    await press(page, "Play answer");
    await press(page, "Pause playback");
    await press(page, "Enter what you said");
    await page.getByLabel("What you said").fill("Thursday morning.");
    await press(page, "Use correction");
    await expect(page.getByText("Thursday morning.")).toBeVisible();
    await expect(page.getByText(/Couldn’t make out/)).toHaveCount(0);
  });
}

test("losing the output device keeps the answer available for replay", async ({ page }) => {
  await review(page, { outputLost: true });
  await press(page, "Play answer");
  await expect(page.getByText(/Check your output device/)).toBeVisible();
  await press(page, "Play answer");
  await expect(page.getByRole("button", { name: "Pause playback" })).toBeVisible();
  await expect(page.getByText(/Check your output device/)).toHaveCount(0);
});
