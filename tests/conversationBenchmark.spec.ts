import { expect, type Page, test } from "@playwright/test";
import { begin, ready, reply } from "./conversation";
import { press } from "./desktop";
import { command, enlargeText, stored } from "./features";

async function benchmark(page: Page) {
  await page.getByText("Conversation benchmark", { exact: true }).click();
  const table = page.getByRole("table", { name: "Conversation benchmark" });
  await expect(table).toBeVisible();
  return table;
}

function saved(page: Page) {
  return page.evaluate(async () => {
    const bridge = Reflect.get(window, "__TAURI_INTERNALS__");
    return (await bridge.invoke("history", {}))[0];
  });
}

async function finish(page: Page) {
  await press(page, "Finish");
  await press(page, "Save and finish");
  await expect.poll(() => stored(page, "studio")).toBe("idle");
}

test("seven completed answers count even after the first recording expires", async ({ page }) => {
  await ready(page);
  await begin(page);
  for (let i = 0; i < 7; i++) await reply(page);
  await press(page, "End conversation");
  const assessment = page.getByRole("region", { name: "Partner feedback" });
  await expect(assessment.getByText("Answer 1 · Replay expired")).toBeVisible();
  await expect(assessment.getByText("Go to answer 7").first()).toBeVisible();
  await expect(page.getByText("88% detected speech · 7 internal gaps")).toBeVisible();
  await expect(page.getByRole("group", { name: "Your answers" }).getByRole("button")).toHaveCount(
    6,
  );
  const table = await benchmark(page);
  const readings = [
    "Yes",
    "Yes",
    "Partly",
    "7",
    "119.0 s",
    "105.0 s",
    "92.4 s",
    "88%",
    "7",
    "7.0 s",
    "4.0",
    "48",
    "2.4 st (7/7)",
    "-4.0 dB (7/7)",
  ];
  await expect(table.getByRole("cell")).toHaveText(readings);
  await press(page, "Answer 2");
  await expect(table.getByRole("cell")).toHaveText(readings);
  await press(page, "Timing and delivery");
  await expect(page.getByText(/Pitch fell about 2.4 semitones/)).toBeVisible();
  await press(page, "Pitch at 0:14");
  await expect(page.getByRole("button", { name: "Pause playback" })).toBeVisible();
  await finish(page);

  const entry = await saved(page);
  expect(entry).toMatchObject({ transcript: null, audioId: null, reflection: null });
  expect(entry.summary.conversation.assessment).toEqual({
    clarity: "yes",
    relevance: "yes",
    goal: "partly",
  });
  expect(entry.summary.conversation.answers).toBe(7);
  expect(JSON.stringify(entry)).not.toMatch(
    /checkout|Thursday|specific time|confirmation|reason|evidence/,
  );
  await press(page, "Progress");
  await page.getByRole("button", { name: /Job interview/ }).click();
  await expect((await benchmark(page)).getByRole("cell")).toHaveText(readings);
  await press(page, "Back to Progress");

  await press(page, "Practice");
  await page.getByRole("button", { name: /Job interview/ }).click();
  await begin(page);
  await reply(page);
  await reply(page);
  await press(page, "End conversation");
  await assessment.getByRole("button", { name: "Go to answer 1" }).click();
  await expect(page.getByRole("button", { name: "Answer 1", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await benchmark(page);
  const cells = (label: string) =>
    table.getByRole("row", { name: new RegExp(label) }).getByRole("cell");
  await expect(cells("Completed answers")).toHaveText(["2", "7"]);
  await expect(cells("Goal achieved")).toHaveText(["Partly", "Partly"]);
  await press(page, "Edit transcript");
  await page.getByLabel("What you said").fill("I tested the form.");
  await press(page, "Use correction");
  await press(page, "Answer 2");
  await expect(assessment).toHaveCount(0);
  await expect(page.getByText(/original assessment no longer applies/)).toBeVisible();
  await expect(cells("Goal achieved")).toHaveText(["Unavailable", "Partly"]);
  await expect(cells("Words per minute")).toHaveText(["32", "48"]);
  await expect(cells("Speech share")).toHaveText(["88%", "88%"]);
  await finish(page);
  expect((await saved(page)).summary.conversation.assessment).toBeUndefined();
  expect(await stored(page, "conversationReplies")).toBe("13");
});

test("personal goals need evidence and a confirmed match, including without captions", async ({
  page,
}) => {
  await page.setViewportSize({ width: 760, height: 580 });
  await ready(page, { language: "Arabic" });
  await press(page, "End practice");
  await enlargeText(page);
  await page.locator("html").evaluate((root) => root.setAttribute("dir", "rtl"));
  const topic = "اجتماع مع فريقي";
  await page.evaluate(() => sessionStorage.setItem("missingGoal", "yes"));
  for (let attempt = 0; attempt < 2; attempt++) {
    await command(page, "rehearsal");
    await page.getByRole("textbox", { name: "What do you want to say?" }).fill(topic);
    await press(page, "Start rehearsing");
    await reply(page);
    await press(page, "End conversation");
    await expect(page.getByText("Insufficient evidence", { exact: true })).toBeVisible();
    const table = await benchmark(page);
    await expect(table.getByText("Words per minute")).toHaveCount(0);
    await expect(table.getByRole("columnheader")).toHaveCount(2);
    if (attempt === 0) {
      await finish(page);
      const entry = await saved(page);
      expect(entry.summary.conversation.assessment.goal).toBe("insufficient");
      expect(JSON.stringify(entry)).not.toContain(topic);
    } else {
      await page.getByRole("checkbox", { name: /Same task and goal/ }).check();
      await expect(table.getByRole("columnheader")).toHaveCount(3);
      expect(
        await table.evaluate(
          (el) => el.closest("main")?.scrollWidth === el.closest("main")?.clientWidth,
        ),
      ).toBe(true);
    }
  }
  expect(await stored(page, "transcribed")).toBeNull();
});

test("saving waits for all included transcripts while discarding stays available", async ({
  page,
}) => {
  await ready(page);
  await page.evaluate(() => {
    const bridge = Reflect.get(window, "__TAURI_INTERNALS__");
    const invoke = bridge.invoke.bind(bridge);
    bridge.invoke = async (name: string, args: { id?: number }) => {
      if (name === "transcribe" && args.id === 1)
        await new Promise<void>((resolve) =>
          window.addEventListener("finish-first", () => resolve(), { once: true }),
        );
      return invoke(name, args);
    };
  });
  await begin(page);
  await reply(page);
  await reply(page);
  await press(page, "End conversation");
  await expect(page.getByText(/checkout is broken/)).toBeVisible();
  await press(page, "Finish");
  await expect(page.getByRole("button", { name: "Save and finish" })).toBeDisabled();
  const summary = page.getByLabel("Save a summary on this device");
  await summary.uncheck();
  await expect(page.getByRole("button", { name: "Finish without saving" })).toBeEnabled();
  await summary.check();
  await page.evaluate(() => window.dispatchEvent(new Event("finish-first")));
  await press(page, "Save and finish");
  await expect.poll(() => stored(page, "studio")).toBe("idle");
  expect((await saved(page)).summary.conversation.words).toBe(24);
});

test("partial feedback leaves the local conversation intact without retrying", async ({ page }) => {
  await ready(page, { openai: "gpt-6-luna" });
  await page.evaluate(() => {
    const answer = window.conversation;
    window.conversation = (cmd, args) => {
      const reply = answer(cmd, args);
      if (cmd !== "conversation_reply" || args.turn?.kind !== "feedback") return reply;
      return reply?.then(() => ({ text: "Try another time.", assessment: { answers: 1 } }));
    };
  });
  await begin(page);
  for (let i = 0; i < 2; i++) {
    await press(page, "Start speaking");
    await press(page, "Review transcript");
    await press(page, "Send transcript");
  }
  await expect(page.getByRole("button", { name: "Start speaking" })).toBeEnabled();
  await press(page, "End conversation");
  await expect(page.getByRole("alert")).toContainText("couldn’t confirm the complete conversation");
  await expect(page.getByRole("region", { name: "Partner feedback" })).toHaveCount(0);
  const table = await benchmark(page);
  await expect(table.getByRole("row", { name: /Completed answers/ }).getByRole("cell")).toHaveText(
    "2",
  );
  await expect(table.getByText("AI · Goal achieved")).toHaveCount(0);
  expect(await stored(page, "conversationReplies")).toBe("4");
});

test("unmeasurable endings show coverage and keep timing available", async ({ page }) => {
  await ready(page);
  await page.evaluate(() => {
    const bridge = Reflect.get(window, "__TAURI_INTERNALS__");
    const invoke = bridge.invoke.bind(bridge);
    bridge.invoke = async (name: string, args: unknown) => {
      const result = await invoke(name, args);
      return name === "delivery" ? { ...result, pitchChange: null, ending: null } : result;
    };
  });
  await begin(page);
  await reply(page);
  await press(page, "End conversation");
  const table = await benchmark(page);
  await expect(table.getByText("Unavailable (0/1)")).toHaveCount(2);
  await expect(table.getByText("4.0", { exact: true })).toBeVisible();
  await press(page, "Timing and delivery");
  await expect(page.getByRole("button", { name: /Pitch at|Ending at/ })).toHaveCount(0);
});
