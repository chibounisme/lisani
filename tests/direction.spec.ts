import { expect, test } from "@playwright/test";
import { begin, hangUp, ready, reply } from "./conversation";
import { openDesktop, press } from "./desktop";
import { command, enlargeText } from "./features";

const answer = "اقتراحي أن نراجع الطلب رقم A-42 عند 10:30.";
const note = "מחר אבדוק את Ticket 42.";

test("the speaker can review and save mixed-direction transcripts in an English window", async ({
  page,
}) => {
  await ready(page);
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  const scenario = page.getByRole("radio", { name: "Ask your manager for more time" });
  await command(page, "rehearsal");
  await expect(scenario).toBeChecked();
  await expect(scenario).toBeFocused();
  await begin(page);
  await reply(page);
  await hangUp(page);
  await press(page, "Answers");
  await press(page, "Edit");
  await page.getByLabel("What you said").fill(answer);
  await expect(page.getByLabel("What you said")).toHaveCSS("direction", "rtl");
  await press(page, "Save changes");
  await expect(page.getByText(answer, { exact: true })).toHaveCSS("direction", "rtl");
  await press(page, "Finish");
  await page.getByLabel("Transcript").check();
  await page.getByText("Ratings and note").click();
  await page.getByLabel(/Private note/).fill(note);
  await expect(page.getByLabel(/Private note/)).toHaveCSS("direction", "rtl");
  await press(page, "Done");
  await press(page, "Save");
  await press(page, "Progress");
  await page.getByRole("button", { name: /Saved practice/ }).click();
  await expect(page.getByText(answer, { exact: true })).toHaveCSS("direction", "rtl");
  await press(page, "Measurements");
  await expect(page.getByText(note, { exact: true })).toHaveCSS("direction", "rtl");
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain(answer);
});

test("mirroring keeps Mac controls clear and elapsed time aligned with the waveform", async ({
  page,
}) => {
  await page.setViewportSize({ width: 760, height: 580 });
  await ready(page, {}, { mac: true });
  await page.locator("html").evaluate((root) => root.setAttribute("dir", "rtl"));
  await enlargeText(page);
  await press(page, "Practice");
  const sidebar = await page.getByRole("complementary").boundingBox();
  expect(sidebar?.x).toBeGreaterThan(500);
  await expect(page.getByRole("banner")).toHaveCount(0);
  const start = page.getByRole("button", { name: "Start" });
  const scenarios = page.getByRole("group", { name: "What would you like to practise?" });
  const action = await start.boundingBox();
  const field = await scenarios.boundingBox();
  if (!action || !field) throw new Error("Missing practice controls");
  expect(action.x + action.width / 2).toBeCloseTo(field.x + field.width / 2, 0);
  const selected = scenarios.locator("label:has(:checked)");
  const left = await selected.locator(".selected").boundingBox();
  const right = await selected.locator("svg").first().boundingBox();
  expect(left?.x).toBeLessThan(right?.x ?? 0);
  const toggle = await page.getByRole("button", { name: "Hide sidebar" }).boundingBox();
  expect(toggle?.x).toBeGreaterThan(92);
  await begin(page);
  await reply(page);
  await hangUp(page);
  await press(page, "Answers");
  const seek = page.getByRole("slider", { name: "Playback position" });
  await expect(seek).toHaveCSS("direction", "ltr");
  await seek.press("ArrowRight");
  await expect(seek).toHaveValue("100");
  await expect(page.getByText("0:00 / 0:17")).toHaveCSS("direction", "ltr");
});

test("long labels and mixed-direction content fit the minimum window", async ({ page }) => {
  await page.setViewportSize({ width: 760, height: 580 });
  await openDesktop(page);
  await enlargeText(page);
  for (const [dir, label] of [
    ["ltr", "Ausdruck und Betonung üben"],
    ["rtl", "التدرب على محادثة جديدة"],
  ]) {
    await page.locator("html").evaluate((root, value) => root.setAttribute("dir", value), dir);
    await page
      .getByRole("main")
      .getByRole("button")
      .evaluate((button, value) => {
        button.textContent = value;
      }, label);
    const overflow = await page
      .locator("button, main, aside")
      .evaluateAll((nodes) =>
        nodes
          .filter(
            (node) =>
              node.scrollWidth > node.clientWidth + 1 ||
              (node.tagName === "BUTTON" && node.scrollHeight > node.clientHeight + 1),
          )
          .map((n) => n.textContent),
      );
    expect(overflow).toEqual([]);
  }
});
