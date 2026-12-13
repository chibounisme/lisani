import { expect, test } from "@playwright/test";
import { openDesktop, press } from "./desktop";
import { command } from "./features";

test("Dictation stays ready for other apps and separates the local test", async ({ page }) => {
  await openDesktop(page, { mac: true });
  await press(page, "Dictation");
  await expect(page.getByRole("button", { name: "Dictation", exact: true })).toHaveAttribute(
    "aria-current",
    "page",
    { timeout: 1300 },
  );
  await press(page, "Dictation settings");
  await page.getByLabel("Global shortcut").selectOption("letter");
  await page.getByRole("switch", { name: "Insert into the focused text field" }).check();
  await press(page, "Dictation");
  await expect(page.locator("kbd")).toHaveText("Ctrl + Option + D");
  expect(await page.evaluate(() => sessionStorage.getItem("micStarts"))).toBeNull();
  await command(page, "dictate");
  await expect.poll(() => page.evaluate(() => sessionStorage.getItem("stream"))).toBe("true");
  await command(page, "dictation-cancel");
  await press(page, "Start dictation");
  await expect(page.getByRole("button", { name: "Stop dictation" })).toBeVisible();
  expect(await page.evaluate(() => sessionStorage.getItem("stream"))).toBe("false");
  await press(page, "Cancel dictation");
  await expect(page.getByRole("heading", { name: "Dictation" })).toBeVisible();
});

test("live insertion keeps working when captions are hidden and stops on a changed field", async ({
  page,
}) => {
  await openDesktop(page, { mac: true });
  await press(page, "Settings");
  await press(page, "Dictation settings");
  await page.getByRole("switch", { name: "Insert into the focused text field" }).check();
  await expect(page.getByLabel("Write text")).toHaveValue("live", { timeout: 2000 });
  await press(page, "General");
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
  await press(page, "Dictation settings");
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

test("a shortcut conflict on restart leaves menu dictation available", async ({ page }) => {
  await openDesktop(page, { mac: true, conflict: true });
  await page.evaluate(() =>
    localStorage.setItem(
      "lisani.preferences.v1",
      JSON.stringify({
        shortcut: "space",
        insert: true,
        liveInsertion: true,
      }),
    ),
  );
  await page.reload();
  await press(page, "Dictation");
  await expect(page.getByText(/couldn’t be registered/)).toBeVisible({ timeout: 1400 });
  await expect(page.locator("kbd")).toHaveCount(0);
  await command(page, "dictate");
  await expect.poll(() => page.evaluate(() => sessionStorage.getItem("stream"))).toBe("true");
  await command(page, "dictation-cancel");
  await press(page, "Dictation settings");
  await page.getByLabel("Write text").selectOption("final");
  await expect(page.getByLabel("Write text")).toHaveValue("final");
  await page.getByLabel("Global shortcut").selectOption("letter");
  await press(page, "Dictation");
  await expect(page.locator("kbd")).toHaveText("Ctrl + Option + D");
});

test("final only can be selected without disabling insertion", async ({ page }) => {
  await openDesktop(page, { mac: true });
  await press(page, "Settings");
  await press(page, "Dictation settings");
  await page.getByRole("switch", { name: "Insert into the focused text field" }).check();
  await page.getByLabel("Write text").selectOption("final", { timeout: 2000 });
  await press(page, "Today");
  await command(page, "dictate");
  await press(page, "Stop dictation");
  expect(await page.evaluate(() => sessionStorage.getItem("stream"))).toBe("false");
  await expect.poll(() => page.evaluate(() => sessionStorage.getItem("inserted"))).toBe("once");
});
