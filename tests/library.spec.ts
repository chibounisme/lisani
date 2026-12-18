import { expect, test } from "@playwright/test";
import { openDesktop, press } from "./desktop";
import { command, stored } from "./features";

test("the entire library leads to partner setup or Quick breath", async ({ page }) => {
  await openDesktop(page);
  await press(page, "Practice");
  const titles = [
    "Practice call",
    "Job interview",
    "A difference of opinion",
    "A difficult conversation",
    "Ship or wait?",
    "Say what works for you",
  ];
  const library = page.getByRole("main");
  await expect(library.getByRole("button")).toHaveCount(titles.length + 2);
  for (const title of titles) {
    await library.getByRole("button", { name: title }).click();
    await expect(page.getByRole("heading", { name: title })).toBeVisible();
    await expect(page.getByRole("combobox", { name: "Conversation partner" })).toHaveValue("off");
    await expect(
      page.getByRole("button", { name: /Switch to|Start speaking|Start conversation/ }),
    ).toHaveCount(0);
    await press(page, "End practice");
  }
  await press(page, "Quick breath");
  await press(page, "Start");
  await expect(page.getByRole("timer", { name: "Time remaining" })).toBeVisible();
  await expect(
    page.getByRole("button", { name: /Practice|Switch|Start speaking|Rest your hands/ }),
  ).toHaveCount(0);
  expect(await stored(page, "micStarts")).toBeNull();
  expect(await stored(page, "conversationStarts")).toBeNull();
});

test("leaving an exercise restores the scrolled library", async ({ page }) => {
  await page.setViewportSize({ width: 760, height: 420 });
  await openDesktop(page);
  await press(page, "Settings");
  await page.getByRole("switch", { name: "Larger text" }).check();
  await press(page, "Practice");
  const last = page.getByRole("button", { name: "Say what works for you" });
  const scroll = () => page.getByRole("main").evaluate((el) => el.scrollTop);
  await page.getByRole("main").evaluate((el) => {
    el.scrollTop = el.scrollHeight;
  });
  await last.scrollIntoViewIfNeeded();
  const offset = await scroll();
  expect(offset).toBeGreaterThan(0);
  await last.click();
  await press(page, "End practice");
  await expect(last).toBeFocused();
  expect(await scroll()).toBe(offset);
});

test("a saved recording remains playable after its exercise leaves the library", async ({
  page,
}) => {
  await openDesktop(page);
  await page.evaluate(() => {
    const bridge = Reflect.get(window, "__TAURI_INTERNALS__");
    return bridge.invoke("save_session", {
      request: {
        summary: {
          exercise: "free",
          followUp: false,
          durationMs: 17000,
          speechMs: null,
          wpm: null,
          gaps: null,
        },
        audioId: 1,
        transcript: "Let's move the meeting to Friday.",
      },
    });
  });
  await command(page, "free");
  await expect(page.getByRole("button", { name: "New rehearsal" })).toBeVisible();
  await press(page, "Progress");
  await page.getByRole("button", { name: /Voice recording/ }).click();
  const entry = page.getByRole("dialog", { name: "Voice recording" });
  await expect(entry).toContainText("Let's move the meeting to Friday.");
  await press(page, "Play answer");
  await expect(entry.getByRole("button", { name: "Pause playback" })).toBeVisible();
});
