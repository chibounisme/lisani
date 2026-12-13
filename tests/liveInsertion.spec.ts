import { expect, test } from "@playwright/test";
import { openDesktop, press } from "./desktop";
import { command } from "./features";

test("live insertion keeps working when captions are hidden and stops on a changed field", async ({
  page,
}) => {
  await openDesktop(page, { mac: true });
  await press(page, "Settings");
  await page.getByRole("switch", { name: "Insert into the focused text field" }).check();
  await expect(page.getByLabel("Write text")).toHaveValue("live", { timeout: 2000 });
  await page.getByRole("switch", { name: /Live (English|transcript)/ }).uncheck();
  await press(page, "Today");
  await command(page, "dictate");
  await expect.poll(() => page.evaluate(() => sessionStorage.getItem("stream"))).toBe("true");
  await expect.poll(() => page.evaluate(() => sessionStorage.getItem("preview"))).toBe("1");
  await expect(page.getByRole("log")).toHaveCount(0);
  expect(await page.evaluate(() => sessionStorage.getItem("barHasWords"))).toBeNull();
  await page.evaluate(() => sessionStorage.setItem("partial", "yes"));
  await press(page, "Stop dictation");
  await expect(page.getByRole("textbox", { name: "Dictated text" })).toHaveValue(/Thursday/);
  await expect(page.getByText(/Some words may already/)).toBeVisible();
  expect(await page.evaluate(() => sessionStorage.getItem("inserted"))).toBeNull();
});

test("older insertion preferences keep final-only delivery until the speaker chooses live", async ({
  page,
}) => {
  await openDesktop(page, { mac: true });
  await page.evaluate(() =>
    localStorage.setItem("lisani.preferences.v1", JSON.stringify({ insert: true })),
  );
  await page.reload();
  await command(page, "dictate");
  await expect.poll(() => page.evaluate(() => sessionStorage.getItem("stream"))).toBe("false");
  await command(page, "dictation-stop");
  await press(page, "Settings");
  await page.getByLabel("Write text").selectOption("live", { timeout: 2000 });
  await press(page, "Try dictation");
  await press(page, "Start dictation");
  await expect(page.getByRole("button", { name: "Stop dictation" })).toBeVisible();
  expect(await page.evaluate(() => sessionStorage.getItem("stream"))).toBe("false");
  await press(page, "Cancel dictation");
  await page.reload();
  await command(page, "dictate");
  await expect.poll(() => page.evaluate(() => sessionStorage.getItem("stream"))).toBe("true");
  await command(page, "dictation-cancel");
});

test("final only can be selected without disabling insertion", async ({ page }) => {
  await openDesktop(page, { mac: true });
  await press(page, "Settings");
  await page.getByRole("switch", { name: "Insert into the focused text field" }).check();
  await page.getByLabel("Write text").selectOption("final", { timeout: 2000 });
  await press(page, "Today");
  await command(page, "dictate");
  await press(page, "Stop dictation");
  expect(await page.evaluate(() => sessionStorage.getItem("stream"))).toBe("false");
  await expect.poll(() => page.evaluate(() => sessionStorage.getItem("inserted"))).toBe("once");
});
