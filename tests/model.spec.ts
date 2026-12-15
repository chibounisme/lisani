import { expect, type Page, test } from "@playwright/test";
import { openDesktop, press } from "./desktop";
import { stored } from "./features";

async function startDownload(page: Page) {
  const time = Date.now();
  await page.clock.install({ time });
  await openDesktop(page, { model: "missing" });
  await press(page, "Settings");
  await expect(page.getByText("148 MB from Hugging Face")).toBeVisible();
  await page.clock.pauseAt(time + 10_000);
  await press(page, "Download English");
  await expect(page.getByRole("progressbar")).toHaveAttribute("value", "1280000");
  await expect(page.getByRole("dialog")).toHaveCount(0);
}

test("a single download follows navigation without opening the microphone", async ({ page }) => {
  await startDownload(page);
  await page.clock.runFor(350);
  await press(page, "Today");
  await press(page, "Settings");
  await expect(page.getByRole("progressbar")).toHaveAttribute("value", "1280000");
  await page.getByRole("combobox", { name: "Microphone" }).selectOption("usb");
  await page.clock.runFor(300);
  await expect(page.getByText("Installed", { exact: true })).toBeVisible();
  await expect(page.getByRole("progressbar")).toHaveCount(0);
  expect(await stored(page, "micStarts")).toBeNull();
});

test("turning off transcripts keeps cancellation available and allows a retry", async ({
  page,
}) => {
  await startDownload(page);
  const transcripts = page.getByRole("switch", { name: "English transcripts" });
  await transcripts.uncheck();
  await expect(page.getByRole("switch", { name: "Live transcript" })).toHaveCount(0);
  await press(page, "Cancel download");
  await page.clock.runFor(800);
  await transcripts.check();
  await expect(page.getByText("Download cancelled.")).toBeVisible();
  await press(page, "Download English");
  await page.clock.runFor(650);
  await expect(page.getByText("Installed", { exact: true })).toBeVisible();
});

test("remove only the verified English model after confirmation", async ({ page }) => {
  await openDesktop(page, { model: "damaged" });
  await press(page, "Settings");
  await expect(page.getByText(/didn’t pass verification/)).toBeVisible();
  await press(page, "Download English");
  await press(page, "Remove English");
  await expect(page.getByRole("dialog")).toContainText(
    "Saved transcripts and recordings will stay",
  );
  await press(page, "Keep English");
  await press(page, "Remove English");
  await press(page, "Remove download");
  await expect(page.getByRole("button", { name: "Download English" })).toBeEnabled();
  await expect(page.getByText(/didn’t pass verification/)).toHaveCount(0);
});

test("the download can recover from a network error in a small mirrored window", async ({
  page,
}) => {
  await page.setViewportSize({ width: 760, height: 580 });
  await openDesktop(page, { model: "missing" });
  await press(page, "Settings");
  await page.evaluate(() => {
    document.documentElement.dir = "rtl";
    document.documentElement.style.fontSize = "120%";
    sessionStorage.setItem("modelOffline", "true");
  });
  await press(page, "Download English");
  await expect(page.getByText(/Check your connection/)).toBeVisible();
  expect(
    await page.getByRole("main").evaluate((main) => main.scrollWidth <= main.clientWidth + 1),
  ).toBe(true);
  await press(page, "Today");
  await press(page, "Settings");
  await expect(page.getByText(/Check your connection/)).toBeVisible();
  await page.evaluate(() => sessionStorage.removeItem("modelOffline"));
  await press(page, "Download English");
  await expect(page.getByText("Installed", { exact: true })).toBeVisible();
  await expect(page.getByText(/Check your connection/)).toHaveCount(0);
});
