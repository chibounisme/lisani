import { expect, test } from "@playwright/test";
import { openDesktop, press } from "./desktop";

import { command } from "./features";

test("the in-app fallback and a tray exercise leave an existing practice alone", async ({
  page,
}) => {
  await openDesktop(page);
  await command(page, "breath");
  await expect(page.getByRole("button", { name: "5 minutes" })).toBeVisible();
  await page.keyboard.press("Escape");
  await press(page, "Start practice");
  await command(page, "dictate");
  await command(page, "pacing");
  await expect(page.getByRole("button", { name: "Start speaking" })).toBeVisible();
  expect(await page.evaluate(() => sessionStorage.getItem("micStarts"))).toBeNull();
});

test("a dictation shortcut returns to a draft without erasing it or recording", async ({
  page,
}) => {
  await openDesktop(page);
  await command(page, "rehearsal");
  const situation = page.getByRole("textbox", { name: "What’s happening?" });
  await situation.fill("The morning train is late.");
  await command(page, "dictate");
  await expect.poll(() => page.evaluate(() => sessionStorage.getItem("declined"))).toBe("yes");
  await expect(situation).toHaveValue("The morning train is late.");
  expect(await page.evaluate(() => sessionStorage.getItem("micStarts"))).toBeNull();
  await press(page, "Cancel");
  await command(page, "dictate");
  await expect(page.getByRole("button", { name: "Stop dictation" })).toBeVisible();
  await command(page, "dictation-cancel");
});

test("external dictation previews locally and expires without saving", async ({ page }) => {
  await page.clock.install();
  await openDesktop(page);
  await command(page, "dictate");
  await expect(page.getByRole("button", { name: "Stop dictation" })).toBeVisible();
  await command(page, "dictation-stop");
  await expect(page.getByRole("textbox", { name: "Dictated text" })).toHaveValue(/Thursday/);
  await expect(page.getByRole("button", { name: "Copy text" })).toBeVisible();
  expect(await page.evaluate(() => sessionStorage.getItem("inserted"))).toBeNull();
  await page.clock.fastForward(121000);
  await press(page, "Progress");
  await expect(page.getByText("No saved practices yet")).toBeVisible();
});

test("external dictation passes only the selected appearance to the indicator", async ({
  page,
}) => {
  await openDesktop(page);
  await press(page, "Settings");
  await press(page, "Dark");
  await page.getByRole("switch", { name: "Larger text" }).check();
  await command(page, "dictate");
  await expect(page.getByRole("button", { name: "Stop dictation" })).toBeVisible();
  expect(
    await page.evaluate(() => JSON.parse(sessionStorage.getItem("appearance") ?? "null")),
  ).toEqual({ theme: "dark", largeText: true });
  await command(page, "dictation-cancel");
});

test("the indicator gets the same clipping decision as the main microphone meter", async ({
  page,
}) => {
  await openDesktop(page);
  await page.evaluate(() => sessionStorage.setItem("signal", "clip"));
  await command(page, "dictate");
  const warning = () => page.evaluate(() => sessionStorage.getItem("indicatorClipping"));
  await expect.poll(warning, { timeout: 1800 }).toBe("true");
  await page.evaluate(() => sessionStorage.removeItem("signal"));
  await expect.poll(warning).toBe("false");
  await command(page, "dictation-cancel");
});

test("releasing hold-to-talk during microphone startup discards the pending recording", async ({
  page,
}) => {
  await openDesktop(page, { delayed: "opening" });
  await command(page, "dictate-hold");
  await expect.poll(() => page.evaluate(() => sessionStorage.getItem("micStarts"))).toBe("1");
  await command(page, "dictation-release");
  await expect(page.getByRole("heading", { name: "Today" })).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new Event("allow-opening")));
  await press(page, "Start practice");
  await expect(page.getByRole("button", { name: "Start speaking" })).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Dictated text" })).toHaveCount(0);
  expect(await page.evaluate(() => sessionStorage.getItem("micStarts"))).toBe("1");
  expect(await page.evaluate(() => sessionStorage.getItem("finished"))).toBeNull();
});

for (const source of ["hold", "toggle", "manual"]) {
  test(`stopping ${source} dictation while checking the model never opens the mic`, async ({
    page,
  }) => {
    await openDesktop(page);
    if (source === "manual") {
      await press(page, "Settings");
      await press(page, "Dictation settings");
      await page.getByLabel("Global shortcut").selectOption("letter");
      await press(page, "Try dictation");
    }
    await page.evaluate(() => sessionStorage.setItem("holdLookup", "next"));
    if (source === "manual") await press(page, "Start dictation");
    else await command(page, source === "hold" ? "dictate-hold" : "dictate");
    const studio = () => page.evaluate(() => sessionStorage.getItem("studio"));
    await expect
      .poll(() => page.evaluate(() => sessionStorage.getItem("holdLookup")))
      .toBe("pending");
    expect(await studio()).toBe("busy");
    await command(
      page,
      source === "manual" ? "quit" : source === "hold" ? "dictation-release" : "dictate",
    );
    await expect.poll(studio).toBe(source === "manual" ? "quit" : "idle");
    await page.evaluate(() => {
      sessionStorage.removeItem("holdLookup");
      window.dispatchEvent(new Event("allow-lookup"));
    });
    await expect(page.getByRole("button", { name: "Settings", exact: true })).toBeVisible();
    expect(await page.evaluate(() => sessionStorage.getItem("micStarts"))).toBeNull();
    expect(await page.evaluate(() => sessionStorage.getItem("finished"))).toBeNull();
  });
}

test("releasing after recording starts keeps a held dictation", async ({ page }) => {
  await openDesktop(page);
  await command(page, "dictate-hold");
  await expect(page.getByRole("button", { name: "Stop dictation" })).toBeVisible();
  await command(page, "dictation-release");
  await expect(page.getByRole("textbox", { name: "Dictated text" })).toHaveValue(/Thursday/);
});

test("a key release cannot override Cancel in the same turn", async ({ page }) => {
  await openDesktop(page);
  await command(page, "dictate-hold");
  await expect(page.getByRole("button", { name: "Stop dictation" })).toBeVisible();
  await page.evaluate(() => {
    for (const detail of ["dictation-cancel", "dictation-release"]) {
      window.dispatchEvent(new CustomEvent("test-command", { detail }));
    }
  });
  await expect(page.getByRole("heading", { name: "Today" })).toBeVisible();
  expect(await page.evaluate(() => sessionStorage.getItem("finished"))).toBeNull();
});

test("a cancelled dictation drops late words and releases the microphone", async ({ page }) => {
  await openDesktop(page, { delayed: "dictation" });
  await command(page, "dictate");
  await press(page, "Stop dictation");
  await expect(page.getByText(/Transcribing on this device/)).toBeVisible();
  await command(page, "dictation-cancel");
  await expect(page.getByRole("heading", { name: "Today" })).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new Event("resolve-dictation")));
  await press(page, "Start practice");
  await press(page, "Start speaking");
  await expect(page.getByRole("button", { name: "Done speaking" })).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Dictated text" })).toHaveCount(0);
});

test("a missing model offers the English download without opening the microphone", async ({
  page,
}) => {
  await openDesktop(page, { model: "missing" });
  await command(page, "dictate");
  await expect(page.getByRole("button", { name: "Download English" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Start dictation" })).toHaveCount(0);
  await expect(page.getByText(/return to your text field/i)).toBeVisible();
  expect(await page.evaluate(() => sessionStorage.getItem("micStarts"))).toBeNull();
  await press(page, "Download English");
  await expect(page.getByText("Installed on this device")).toBeVisible();
  await press(page, "Start dictation");
  await press(page, "Cancel dictation");
  await expect(page.getByRole("heading", { name: "Today" })).toBeVisible();
});
for (const changed of [false, true]) {
  test(`an opted-in Mac field ${changed ? "changes and requires preview" : "receives the local transcript once"}`, async ({
    page,
  }) => {
    await openDesktop(page, { mac: true, changed });
    await press(page, "Settings");
    await press(page, "Dictation settings");
    await page.getByRole("switch", { name: "Insert into the focused text field" }).check();
    await press(page, "Today");
    await command(page, "dictate");
    await press(page, "Stop dictation");
    if (changed) {
      await expect(page.getByRole("textbox", { name: "Dictated text" })).toBeVisible();
      await expect(page.getByText(/couldn’t verify/i)).toBeVisible();
    } else {
      await expect(page.getByRole("heading", { name: "Today" })).toBeVisible();
    }
    expect(await page.evaluate(() => sessionStorage.getItem("inserted"))).toBe(
      changed ? null : "once",
    );
  });
}
test("a release while the model is missing does not stop the next manual recording", async ({
  page,
}) => {
  await openDesktop(page, { model: "missing" });
  await command(page, "dictate-hold");
  await expect(page.getByRole("button", { name: "Download English" })).toBeVisible();
  await command(page, "dictation-release");
  await press(page, "Download English");
  await expect(page.getByText("Installed on this device")).toBeVisible();
  await press(page, "Start dictation");
  await expect(page.getByRole("button", { name: "Stop dictation" })).toBeVisible();
  await press(page, "Cancel dictation");
});
test("a shortcut conflict preserves the current choice and in-app test field", async ({ page }) => {
  await openDesktop(page, { conflict: true });
  await press(page, "Settings");
  await press(page, "Dictation settings");
  const shortcut = page.getByLabel("Global shortcut");
  await shortcut.selectOption("letter");
  await page.getByLabel("Shortcut behavior").selectOption("hold");
  await shortcut.selectOption("space");
  await expect(page.getByRole("alert")).toContainText("couldn’t be registered");
  await expect(shortcut).toHaveValue("letter");
  await press(page, "Try dictation");
  await press(page, "Start dictation");
  await press(page, "Stop dictation");
  await expect(page.getByRole("textbox", { name: "Dictated text" })).toHaveValue(/Thursday/);
  await press(page, "Done");
  await page.reload();
  await press(page, "Settings");
  await press(page, "Dictation settings");
  await expect(shortcut).toHaveValue("letter");
  await expect(page.getByLabel("Shortcut behavior")).toHaveValue("hold");
});
