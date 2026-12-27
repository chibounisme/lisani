import { expect, test } from "@playwright/test";
import { openDesktop, press } from "../../support/desktop";
import { command, stored } from "../../support/features";

test("retired scene commands cannot open a practice or start a selected scenario", async ({
  page,
}) => {
  await openDesktop(page);
  const box = page.getByRole("radio", { name: "Reschedule an appointment" });
  await box.check();
  await expect(page.getByRole("navigation").getByRole("button")).toHaveText([
    "Practice",
    "Breathing",
    "History",
    "Stats",
    "Usage",
    "Settings",
    "Help",
  ]);
  for (const id of ["practice", "call", "interview", "boundary", "introduction"])
    await command(page, id);
  await expect(box).toBeChecked();
  for (const key of ["sceneShared", "micStarts", "studio", "conversationStarts"])
    expect(await stored(page, key)).toBeNull();
});

test("a saved recording remains playable after its exercise leaves the library", async ({
  page,
}) => {
  await openDesktop(page, {
    legacy: [
      {
        summary: {
          exercise: "conversation-interview",
          followUp: false,
          durationMs: 17000,
          speechMs: null,
          wpm: null,
          gaps: null,
        },
        hasAudio: true,
        hasText: true,
        transcript: "Let's move the meeting to Friday.",
      },
    ],
  });
  await command(page, "free");
  await expect(page.getByRole("button", { name: "Start" })).toBeVisible();
  await press(page, "History");
  await page.getByRole("button", { name: /^Job interview/ }).click();
  const entry = page.getByRole("region", { name: "Job interview · AI conversation" });
  await expect(entry).toContainText("Let's move the meeting to Friday.");
  await press(page, "Play answer");
  await expect(entry.getByRole("button", { name: "Pause playback" })).toBeVisible();
  await press(page, "Back to history");
  await expect(page.getByRole("button", { name: /^Job interview/ })).toBeFocused();
  await expect(entry).toHaveCount(0);
});

test("a timing error changes language without measuring the recording again", async ({ page }) => {
  await openDesktop(page, { legacy: [{ summary: { exercise: "free" }, hasAudio: true }] });
  await page.evaluate(() => {
    const invoke = window.conversation;
    window.conversation = (cmd, args) => {
      if (cmd !== "delivery") return invoke(cmd, args);
      const count = Number(sessionStorage.getItem("measurements"));
      sessionStorage.setItem("measurements", String(count + 1));
      return Promise.reject("error.timing");
    };
  });
  await press(page, "History");
  await page.getByRole("button", { name: /^Voice recording/ }).click();
  const alert = page.locator(".saved").getByRole("alert");
  await expect(alert).toHaveText("Speech timing unavailable.");
  const count = await stored(page, "measurements");
  await page.evaluate(() => {
    localStorage.setItem("lisani.preferences.v1", JSON.stringify({ appLanguage: "ar" }));
    window.dispatchEvent(new StorageEvent("storage"));
  });
  await expect(alert).toHaveText("توقيت الكلام غير متاح.");
  await expect.poll(() => stored(page, "nativeLanguage")).toBe("ar");
  expect(await stored(page, "measurements")).toBe(count);
});

test("leaving a saved practice releases audio that arrives back on the list", async ({ page }) => {
  await openDesktop(page, { legacy: [{ summary: { exercise: "free" }, hasAudio: true }] });
  await page.evaluate(() => {
    const bridge = Reflect.get(window, "__TAURI_INTERNALS__");
    const invoke = bridge.invoke.bind(bridge);
    bridge.invoke = async (command: string, args: { id: number }) => {
      const result = await invoke(command, args);
      if (command === "session_details") {
        sessionStorage.setItem("lastClip", String(result.take.id));
        await new Promise<void>((resolve) =>
          window.addEventListener("show-details", () => resolve(), { once: true }),
        );
      }
      if (command === "discard_clip" && String(args.id) === sessionStorage.getItem("lastClip"))
        sessionStorage.setItem("released", "yes");
      return result;
    };
  });
  await press(page, "History");
  const row = page.getByRole("button", { name: /^Voice recording/ });
  await row.click();
  await expect.poll(() => stored(page, "lastClip")).not.toBeNull();
  await press(page, "Back to history");
  await page.evaluate(() => window.dispatchEvent(new Event("show-details")));
  await expect.poll(() => stored(page, "released")).toBe("yes");
  await expect(row).toBeFocused();
  await expect(page.getByRole("button", { name: "Play answer" })).toHaveCount(0);
});
