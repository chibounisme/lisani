import { expect, test } from "@playwright/test";
import { begin, hangUp, ready } from "../support/conversation";
import { press } from "../support/desktop";
import { command, stored } from "../support/features";
import { latest } from "../support/sessions";

for (const pause of ["Escape", "blur", "quit"]) {
  test(`a key retry stays muted after ${pause} during connection`, async ({ page }) => {
    await ready(page);
    await page.evaluate(() => {
      const invoke = window.conversation;
      window.conversation = (cmd, args) => {
        if (cmd !== "live_offer") return invoke(cmd, args);
        window.conversation = invoke;
        sessionStorage.setItem("pendingOffer", "yes");
        return new Promise((_, reject) =>
          window.addEventListener("reject-offer", () => reject("error.rejectedKey"), {
            once: true,
          }),
        );
      };
    });
    await press(page, "Start");
    await expect.poll(() => stored(page, "pendingOffer")).toBe("yes");
    if (pause === "Escape") await page.keyboard.press("Escape");
    else if (pause === "blur") await page.evaluate(() => window.dispatchEvent(new Event("blur")));
    else {
      await command(page, "quit");
      await page
        .getByRole("dialog", { name: "Quit Lisani?" })
        .getByRole("button", { name: "Cancel" })
        .click();
    }
    await page.evaluate(() => window.dispatchEvent(new Event("reject-offer")));
    const connect = page.getByRole("dialog", { name: "Connect to OpenAI" });
    await expect(connect.getByRole("alert")).toContainText("rejected this API key");
    await press(page, "Replace key");
    await begin(page);
    await expect(page.getByRole("button", { name: "Unmute" })).toBeEnabled();
    await page.clock.runFor(500);
    expect(await stored(page, "conversationStarts")).toBe("2");
    expect(await stored(page, "micStarts")).toBeNull();
    await expect(page.getByRole("meter")).toHaveCount(0);
    await press(page, "Unmute");
    await expect(page.getByRole("meter")).toBeVisible();
    expect(await stored(page, "micStarts")).toBe("1");
    await hangUp(page);
    await expect(page.locator(".conversation-timeline")).toBeVisible();
    expect((await latest(page)).measures).toContainEqual(
      expect.objectContaining({ kind: "mute", startMs: 0 }),
    );
  });
}
