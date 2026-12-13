import { expect, test } from "@playwright/test";
import { press } from "./desktop";
import { enable, recording } from "./dictate";
import { command, stored } from "./features";

test("the in-app fallback and a tray exercise leave an existing practice alone", async ({
  page,
}) => {
  await enable(page, { mac: false });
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
  await enable(page, { mac: false });
  await command(page, "rehearsal");
  const situation = page.getByRole("textbox", { name: "What’s happening?" });
  await situation.fill("The morning train is late.");
  await command(page, "dictate");
  await expect.poll(() => page.evaluate(() => sessionStorage.getItem("declined"))).toBe("yes");
  await expect(situation).toHaveValue("The morning train is late.");
  expect(await page.evaluate(() => sessionStorage.getItem("micStarts"))).toBeNull();
  await press(page, "Cancel");
  await command(page, "dictate");
  await recording(page);
  await command(page, "dictation-cancel");
});

test("external dictation previews locally and expires without saving", async ({ page }) => {
  await page.clock.install();
  await enable(page, { mac: false });
  await command(page, "dictate");
  await recording(page);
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
  await enable(page, { mac: false });
  await press(page, "Settings");
  await press(page, "Dark");
  await page.getByRole("switch", { name: "Larger text" }).check();
  await command(page, "dictate");
  await recording(page);
  expect(
    await page.evaluate(() => JSON.parse(sessionStorage.getItem("appearance") ?? "null")),
  ).toEqual({ theme: "dark", largeText: true });
  await command(page, "dictation-cancel");
});

test("the indicator gets the same clipping decision as the main microphone meter", async ({
  page,
}) => {
  await enable(page, { mac: false });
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
  await enable(page, { delayed: "opening" });
  await command(page, "dictate-hold");
  await expect.poll(() => page.evaluate(() => sessionStorage.getItem("micStarts"))).toBe("1");
  await command(page, "dictation-release");
  await expect(page.locator(".shell")).not.toHaveAttribute("inert", "");
  await expect(page.getByRole("heading", { name: "Today" })).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new Event("allow-opening")));
  await press(page, "Start practice");
  await expect(page.getByRole("button", { name: "Start speaking" })).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Dictated text" })).toHaveCount(0);
  expect(await page.evaluate(() => sessionStorage.getItem("micStarts"))).toBe("1");
  expect(await page.evaluate(() => sessionStorage.getItem("finished"))).toBeNull();
});

for (const source of ["hold", "toggle", "quit"]) {
  test(`stopping ${source} dictation while checking the model never opens the mic`, async ({
    page,
  }) => {
    await enable(page, { mac: false });
    await page.evaluate(() => sessionStorage.setItem("holdLookup", "next"));
    await command(page, source === "hold" ? "dictate-hold" : "dictate");
    const studio = () => page.evaluate(() => sessionStorage.getItem("studio"));
    await expect
      .poll(() => page.evaluate(() => sessionStorage.getItem("holdLookup")))
      .toBe("pending");
    expect(await studio()).not.toBe("busy");
    await command(
      page,
      source === "quit" ? "quit" : source === "hold" ? "dictation-release" : "dictate",
    );
    await expect(page.locator(".shell")).not.toHaveAttribute("inert", "");
    if (source === "quit") await expect.poll(studio).toBe("quit");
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
  await enable(page, { mac: false });
  await command(page, "dictate-hold");
  await recording(page);
  await command(page, "dictation-release");
  await expect(page.getByRole("textbox", { name: "Dictated text" })).toHaveValue(/Thursday/);
});

test("a key release cannot override Cancel in the same turn", async ({ page }) => {
  await enable(page, { mac: false });
  await command(page, "dictate-hold");
  await recording(page);
  await page.evaluate(() => {
    for (const detail of ["dictation-cancel", "dictation-release"]) {
      window.dispatchEvent(new CustomEvent("test-command", { detail }));
    }
  });
  await expect(page.getByRole("heading", { name: "Today" })).toBeVisible();
  expect(await page.evaluate(() => sessionStorage.getItem("finished"))).toBeNull();
});

test("a cancelled dictation drops late words and releases the microphone", async ({ page }) => {
  await enable(page, { delayed: "dictation" });
  await command(page, "dictate");
  await recording(page);
  await command(page, "dictation-stop");
  await expect.poll(() => stored(page, "frame")).toBe("finishing");
  await page.evaluate(() =>
    window.dictate("dictation_frame", { phase: "recording", levels: [0.5], clipping: false }),
  );
  expect(await stored(page, "frame")).toBe("finishing");
  await command(page, "dictation-cancel");
  await expect(page.getByRole("heading", { name: "Today" })).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new Event("resolve-dictation")));
  await press(page, "Start practice");
  await press(page, "Start speaking");
  await expect(page.getByRole("button", { name: "Done speaking" })).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Dictated text" })).toHaveCount(0);
});

test("a missing model opens the matching setting and never records on download", async ({
  page,
}) => {
  await enable(page, { mac: true, model: "missing" });
  await command(page, "dictate-hold");
  await expect(
    page.getByRole("button", { name: "Dictation settings", pressed: true }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Start dictation" })).toHaveCount(0);
  await command(page, "dictation-release");
  await press(page, "Download English");
  await expect(page.getByRole("progressbar")).toHaveCount(0);
  expect(await stored(page, "micStarts")).toBeNull();
  await command(page, "dictate");
  await recording(page);
  await command(page, "dictation-cancel");
  await expect(page.getByRole("switch", { name: "Enable dictation" })).toBeChecked();
});

for (const changed of [false, true]) {
  test(`an enabled Mac field ${changed ? "changes and requires manual copy" : "receives the result only once"}`, async ({
    page,
  }) => {
    await enable(page, { mac: true, changed });
    await command(page, "dictate");
    await recording(page);
    await command(page, "dictation-stop");
    if (changed) {
      await expect(page.getByRole("textbox", { name: "Dictated text" })).toHaveValue(/Thursday/);
      await expect(page.getByText(/couldn’t verify/)).toBeVisible();
      await expect(page.getByRole("button", { name: "Ask OpenAI…" })).toHaveCount(0);
      await press(page, "Close");
    }
    await expect(page.locator(".shell[inert]")).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "Today" })).toBeVisible();
    await expect(page.locator(".notice")).toHaveCount(0);
    expect(await stored(page, "inserted")).toBe(changed ? null : "once");
    expect(await stored(page, "reviewId")).toBeNull();
    expect(await stored(page, "barHasWords")).toBeNull();
  });
}

test("an occupied shortcut preserves the working combination", async ({ page }) => {
  await enable(page, { mac: true, conflict: true });
  await press(page, "Settings");
  await press(page, "Dictation settings");
  const shortcut = page.getByLabel("Global shortcut");
  await shortcut.selectOption("space");
  await expect(page.getByRole("alert")).toContainText("couldn’t be registered");
  await expect(shortcut).toHaveValue("letter");
  await page.reload();
  await expect.poll(() => stored(page, "shortcut")).toBe("letter");
});

test("permission failure ends the session and leaves the next recording available", async ({
  page,
}) => {
  await enable(page, { mac: true, denied: true });
  await command(page, "dictate");
  await expect(page.getByRole("alert")).toContainText("Allow microphone");
  await expect.poll(() => stored(page, "studio")).toBe("idle");
  await press(page, "Close");
  await page.evaluate(() => sessionStorage.setItem("granted", "yes"));
  await command(page, "dictate");
  await recording(page);
  await command(page, "dictation-cancel");
});
