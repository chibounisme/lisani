import { expect, type Page, test } from "@playwright/test";
import { begin, hangUp, openRehearsal, ready, reply, signalReply } from "./conversation";
import { press } from "./desktop";
import { command, enlargeText, stored } from "./features";

async function benchmark(page: Page) {
  await page.getByText("Compare", { exact: true }).click();
  const table = page.getByRole("table", { name: "Comparison" });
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
  await press(page, "Save");
  await expect.poll(() => stored(page, "studio")).toBe("idle");
}

test("seven completed answers count even after the first recording expires", async ({ page }) => {
  test.slow();
  await ready(page);
  await begin(page);
  for (let i = 0; i < 7; i++) await reply(page);
  await hangUp(page);
  const assessment = page.getByRole("region", { name: "Partner feedback" });
  await expect(assessment.getByText("Answer 1 · Replay expired")).toBeVisible();
  await expect(assessment.getByText("Go to answer 7").first()).toBeVisible();
  const table = await benchmark(page);
  await expect(page.getByText("88% detected speech · 7 internal gaps")).toBeVisible();
  await press(page, "Answers");
  await expect(page.getByRole("group", { name: "Your answers" }).getByRole("button")).toHaveCount(
    6,
  );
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
  await press(page, "Speech analysis");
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
  await page.getByRole("button", { name: /Saved practice/ }).click();
  await expect((await benchmark(page)).getByRole("cell")).toHaveText(readings);
  await press(page, "Back to Progress");

  await openRehearsal(page);
  await begin(page);
  await reply(page);
  await reply(page);
  await hangUp(page);
  await assessment.getByRole("button", { name: "Go to answer 1" }).click();
  await expect(page.getByRole("button", { name: "Answer 1", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await benchmark(page);
  await page.getByRole("checkbox", { name: /Same task and goal/ }).check();
  const cells = (label: string) =>
    table.getByRole("row", { name: new RegExp(label) }).getByRole("cell");
  await expect(cells("Completed answers")).toHaveText(["2", "7"]);
  await expect(cells("Goal achieved")).toHaveText(["Partly", "Partly"]);
  await press(page, "Edit");
  await page.getByLabel("What you said").fill("I tested the form.");
  await press(page, "Save changes");
  await press(page, "Answer 2");
  await expect(assessment).toHaveCount(0);
  await expect(page.getByText(/original feedback was removed/)).toBeVisible();
  await benchmark(page);
  await page.getByRole("checkbox", { name: /Same task and goal/ }).check();
  await expect(cells("Goal achieved")).toHaveText(["Unavailable", "Partly"]);
  await expect(cells("Words per minute")).toHaveText(["32", "48"]);
  await expect(cells("Speech share")).toHaveText(["88%", "88%"]);
  await finish(page);
  expect((await saved(page)).summary.conversation.assessment).toBeUndefined();
  expect(await stored(page, "conversationReplies")).toBe("13");
});

test("personal goals need evidence and a confirmed match", async ({ page }) => {
  await page.setViewportSize({ width: 760, height: 580 });
  await ready(page);
  await page.evaluate(() => sessionStorage.setItem("spokenLanguage", "Arabic"));
  await enlargeText(page);
  await page.locator("html").evaluate((root) => root.setAttribute("dir", "rtl"));
  const topic = "Introduce yourself to a new coworker";
  await page.evaluate(() => sessionStorage.setItem("missingGoal", "yes"));
  for (let attempt = 0; attempt < 2; attempt++) {
    await command(page, "rehearsal");
    await page.getByRole("radio", { name: topic }).check();
    await begin(page);
    await reply(page);
    await hangUp(page);
    await expect(page.getByText("Insufficient evidence", { exact: true })).toBeVisible();
    const table = await benchmark(page);
    await expect(table.getByText("Words per minute")).toHaveCount(0);
    await expect(table.getByRole("columnheader")).toHaveCount(2);
    if (attempt === 0) {
      await finish(page);
      const entry = await saved(page);
      expect(entry.summary.conversation.assessment.goal).toBe("insufficient");
      expect(JSON.stringify(entry)).not.toContain(topic);
      expect(JSON.stringify(entry)).not.toContain("زميلي");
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

test("Arabic and French answers share one call and save as mixed languages", async ({ page }) => {
  await ready(page);
  await begin(page);
  for (const [answer, question] of [
    ["نهار الثلاثاء ما نجمش، نبدلوا الموعد؟", "وقتاش تنجم؟"],
    ["Je suis disponible jeudi matin à partir de dix heures.", "Jeudi à dix heures, ça vous va ?"],
  ] as const) {
    await page.evaluate(
      ({ input, output }) => {
        sessionStorage.setItem("finalReading", input);
        sessionStorage.setItem("conversationText", output);
      },
      { input: answer, output: question },
    );
    await signalReply(page);
    await expect(page.getByRole("heading", { name: question })).toBeVisible();
    await expect(page.getByRole("meter")).toBeVisible();
  }
  await page.evaluate(() => sessionStorage.setItem("spokenLanguage", "Mixed"));
  await hangUp(page);
  const table = await benchmark(page);
  await expect(page.getByRole("region", { name: "Whole conversation" })).toContainText(
    "Mixed languages",
  );
  await expect(table.getByText("Words per minute")).toHaveCount(0);
  await finish(page);
  expect((await saved(page)).summary).toMatchObject({
    language: "Mixed",
    wpm: null,
    conversation: { answers: 2, words: null },
  });
  expect(await stored(page, "conversationStarts")).toBe("1");
});

test("missing input transcript preserves the exchange without word-rate estimates", async ({
  page,
}) => {
  await ready(page, {}, { missingTranscript: true });
  await begin(page);
  await reply(page);
  await hangUp(page);
  const table = await benchmark(page);
  await expect(table.getByRole("row", { name: /Completed answers/ })).toContainText("1");
  expect(await stored(page, "transcribed")).toBeNull();
  await press(page, "Finish");
  await expect(page.getByLabel("Transcript")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Save", exact: true })).toBeEnabled();
});

test("partial feedback leaves the local conversation intact without retrying", async ({ page }) => {
  await ready(page, { openai: "gpt-live-1.2" });
  await page.evaluate(() => {
    const answer = window.conversation;
    window.conversation = (cmd, args) => {
      const reply = answer(cmd, args);
      if (cmd !== "conversation_reply" || args.turn?.kind !== "feedback") return reply;
      return reply?.then(() => ({ text: "Try another time.", assessment: { answers: 1 } }));
    };
  });
  await begin(page);
  for (let i = 0; i < 2; i++) await reply(page);
  await hangUp(page);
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
  test.slow();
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
  await hangUp(page);
  const table = await benchmark(page);
  await expect(table.getByText("Unavailable (0/1)")).toHaveCount(2);
  await expect(table.getByText("4.0", { exact: true })).toBeVisible();
  await press(page, "Speech analysis");
  await expect(page.getByRole("button", { name: /Pitch at|Ending at/ })).toHaveCount(0);
});
