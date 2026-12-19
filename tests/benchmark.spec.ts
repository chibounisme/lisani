import { expect, type Page, test } from "@playwright/test";
import { begin, openRehearsal, ready, reply, review } from "./conversation";
import { press } from "./desktop";
import { command, enlargeText, stored } from "./features";

async function previous(page: Page, exercise: string, language: string) {
  await page.evaluate(
    async (fields) => {
      const bridge = Reflect.get(window, "__TAURI_INTERNALS__");
      const summary = {
        ...fields,
        followUp: false,
        durationMs: 12000,
        speechMs: 9000,
        gaps: 0,
        wpm: null,
        clarity: 2,
      };
      await bridge.invoke("save_session", { request: { summary } });
    },
    { exercise, language },
  );
}

test("Review and Progress compare the same answer and keep personal ratings separate", async ({
  page,
}) => {
  await review(page);
  await previous(page, "conversation-personal", "English");
  await press(page, "Timing and delivery");
  const table = page.getByRole("table", { name: "Answer timing" });
  await expect(table.getByRole("columnheader")).toHaveText(["Measure", "This answer", "Previous"]);
  await expect(table.getByRole("cell")).toHaveText([
    "17.0 s",
    "12.0 s",
    "13.2 s",
    "9.0 s",
    "78%",
    "75%",
    "1",
    "0",
    "3.5",
    "0.0",
    "42 wpm",
    "Unavailable",
  ]);
  await press(page, "Edit transcript");
  await page.getByLabel("What you said").fill("I helped design and then test the new checkout.");
  await press(page, "Use correction");
  await expect(table.getByText("32 wpm")).toBeVisible();
  const readings = await table.getByRole("cell").allTextContents();
  await press(page, "Finish");
  await page.getByText("Your ratings and note").click();
  await page.getByLabel("My point came through clearly.").selectOption("3");
  await page.getByLabel("I found the words I wanted.").selectOption("2");
  await page.getByLabel("I felt comfortable speaking.").selectOption("1");
  await press(page, "Save and finish");
  await press(page, "Progress");
  const rows = page.getByRole("button", { name: /Your rehearsal · AI conversation/ });
  await rows.first().click();
  await expect(
    page.getByRole("region", { name: "Your ratings" }).getByText("Yes", { exact: true }),
  ).toBeVisible();
  await expect(page.getByText("Previous · Partly")).toBeVisible();
  await expect(
    page.getByRole("region", { name: "Your ratings" }).getByText("Partly", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("region", { name: "Your ratings" }).getByText("Not yet", { exact: true }),
  ).toBeVisible();
  await page.getByText("Measurements").click();
  await expect(table.getByRole("cell")).toHaveText(readings);
  await press(page, "Back to Progress");
  await rows.last().click();
  await page.getByText("Measurements").click();
  await expect(table.getByRole("columnheader")).toHaveCount(2);
  await press(page, "Delete");
  await press(page, "Delete practice");
  await rows.click();
  await expect(page.getByText("Previous · Partly")).toHaveCount(0);
  await page.getByText("Measurements").click();
  await expect(table.getByRole("columnheader")).toHaveCount(2);
  expect(await stored(page, "conversationReplies")).toBe("3");
});

test("a personal follow-up has its own comparison even without transcripts", async ({ page }) => {
  await page.setViewportSize({ width: 760, height: 580 });
  await ready(page, { language: "Arabic" });
  await press(page, "End practice");
  await press(page, "Settings");
  await press(page, "Dark");
  await enlargeText(page);
  await page.locator("html").evaluate((root) => {
    root.setAttribute("dir", "rtl");
  });
  await command(page, "rehearsal");
  await page.getByRole("textbox", { name: "What do you want to say?" }).fill("نحدد وقتًا آخر");
  await press(page, "Review scene");
  await page.getByRole("textbox", { name: "Conversation partner" }).fill("مديري");
  await begin(page);
  await reply(page);
  await reply(page);
  await press(page, "End conversation");
  await previous(page, "conversation-personal", "Arabic");
  await press(page, "Timing and delivery");
  const table = page.getByRole("table", { name: "Answer timing" });
  await expect(table.getByText("78%")).toBeVisible();
  await expect(table.getByRole("columnheader")).toHaveCount(2);
  await press(page, "Answer 1");
  await press(page, "Timing and delivery");
  await expect(page.getByText(/Your rehearsal topics may differ/)).toBeVisible();
  await expect(table.getByRole("columnheader")).toHaveCount(3);
  await expect(table.getByText("Overall pace")).toHaveCount(0);
  expect(await stored(page, "transcribed")).toBeNull();
  expect(await stored(page, "conversationReplies")).toBe("4");
  await table.scrollIntoViewIfNeeded();
  expect(
    await table.evaluate(
      (el) => el.closest("main")?.scrollWidth === el.closest("main")?.clientWidth,
    ),
  ).toBe(true);
});

test("the selected answer keeps its original partner language after a switch", async ({ page }) => {
  await ready(page, { language: "French" });
  await begin(page);
  await reply(page);
  await press(page, "OpenAI settings");
  await page.getByRole("button", { name: /Voice and practice/ }).click();
  await page.getByLabel("Partner language").selectOption("English");
  await begin(page);
  await reply(page);
  await press(page, "End conversation");
  await previous(page, "conversation-personal", "French");
  await press(page, "Timing and delivery");
  const table = page.getByRole("table", { name: "Answer timing" });
  await expect(table.getByText("42 wpm")).toBeVisible();
  await expect(table.getByText("Previous")).toHaveCount(0);
  await press(page, "Answer 1");
  await press(page, "Timing and delivery");
  await expect(page.getByText(/Previous saved first answer · French/)).toBeVisible();
  await expect(table.getByText("Overall pace")).toHaveCount(0);
  await press(page, "Finish");
  await press(page, "Save and finish");
  const latest = await page.evaluate(async () => {
    const bridge = Reflect.get(window, "__TAURI_INTERNALS__");
    return (await bridge.invoke("history", {}))[0];
  });
  expect(latest.summary).toMatchObject({ language: "French", followUp: false, wpm: null });
});

test("unavailable history leaves the measured answer playable and skippable", async ({ page }) => {
  await ready(page);
  await begin(page);
  await reply(page);
  await press(page, "End conversation");
  await page.evaluate(() => {
    const bridge = Reflect.get(window, "__TAURI_INTERNALS__");
    const invoke = bridge.invoke.bind(bridge);
    bridge.invoke = async (name: string, args: unknown) => {
      if (name === "history") throw "Cannot open database";
      return invoke(name, args);
    };
  });
  await press(page, "Timing and delivery");
  await expect(page.getByText("Couldn’t load saved answers for comparison.")).toBeVisible();
  await expect(page.getByText("78%")).toBeVisible();
  await press(page, "Play answer");
  await expect(page.getByRole("button", { name: "Pause playback" })).toBeVisible();
  await press(page, "Finish");
  await page.getByLabel("Save a summary on this device").uncheck();
  await press(page, "Finish without saving");
  await expect.poll(() => stored(page, "studio")).toBe("idle");
});

test("a pending history clear cannot bring back a deleted comparison", async ({ page }) => {
  await ready(page);
  await press(page, "End practice");
  await previous(page, "conversation-personal", "English");
  await press(page, "Progress");
  await press(page, "Clear history");
  await page.evaluate(() => {
    const bridge = Reflect.get(window, "__TAURI_INTERNALS__");
    const invoke = bridge.invoke.bind(bridge);
    bridge.invoke = async (name: string, args: unknown) => {
      if (name === "delete_history") {
        await new Promise<void>((resolve) => {
          window.addEventListener("finish-clear", () => resolve(), { once: true });
        });
      }
      if (name === "history") sessionStorage.setItem("read-history", "yes");
      return invoke(name, args);
    };
  });
  await press(page, "Delete all practices");
  await openRehearsal(page);
  await begin(page);
  await reply(page);
  await press(page, "End conversation");
  await press(page, "Timing and delivery");
  const table = page.getByRole("table", { name: "Answer timing" });
  await expect(table.getByText("42 wpm")).toBeVisible();
  expect(await stored(page, "read-history")).toBeNull();
  await page.evaluate(() => window.dispatchEvent(new Event("finish-clear")));
  await expect.poll(() => stored(page, "read-history")).toBe("yes");
  await expect(table.getByRole("columnheader")).toHaveCount(2);
});
