import { expect, test } from "@playwright/test";
import { begin, ready, reply } from "./conversation";
import { openDesktop, press } from "./desktop";
import { command } from "./features";

const answer = "اقتراحي أن نراجع الطلب رقم A-42 عند 10:30.";
const note = "מחר אבדוק את Ticket 42.";

test("the speaker can write and save mixed-direction answers in an English window", async ({
  page,
}) => {
  await ready(page);
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await press(page, "End practice");
  await command(page, "rehearsal");
  await page.getByRole("textbox", { name: "What do you want to say?" }).fill("غَدًا لَدَيَّ مُقَابَلَةُ عَمَلٍ.");
  await press(page, "Listener and goal");
  await page.getByLabel("Who’s listening?").fill("فريق الهندسة");
  await page.getByLabel("Your goal").fill("نحدد موعدًا آخر.");
  await expect(page.getByLabel("Who’s listening?")).toHaveCSS("direction", "rtl");
  await press(page, "Done");
  await press(page, "Start rehearsing");
  await press(page, "Type a reply");
  await page.getByLabel("Your reply").fill(answer);
  await expect(page.getByLabel("Your reply")).toHaveCSS("direction", "rtl");
  await press(page, "Send reply");
  await expect(page.getByRole("heading", { name: /Thursday/ })).toBeVisible();
  await press(page, "End conversation");
  await expect(page.getByText(answer, { exact: true })).toHaveCSS("direction", "rtl");
  await expect(page.getByText("نحدد موعدًا آخر.")).toHaveCSS("direction", "rtl");
  await press(page, "Finish");
  await page.getByLabel("Keep answer text").check();
  await page.getByText("Rating and note").click();
  await page.getByLabel(/Private note/).fill(note);
  await expect(page.getByLabel(/Private note/)).toHaveCSS("direction", "rtl");
  await press(page, "Save and finish");
  await press(page, "Progress");
  await page.getByRole("button", { name: /Your rehearsal/ }).click();
  for (const text of [answer, note]) {
    await expect(page.getByText(text, { exact: true })).toHaveCSS("direction", "rtl");
  }
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain(answer);
});

test("mirroring keeps Mac controls clear and elapsed time aligned with the waveform", async ({
  page,
}) => {
  await page.setViewportSize({ width: 760, height: 580 });
  await ready(page, {}, { mac: true });
  await press(page, "End practice");
  await page.locator("html").evaluate((root) => root.setAttribute("dir", "rtl"));
  await press(page, "Settings");
  await press(page, "Theme");
  const text = page.getByRole("switch", { name: "Larger text" });
  await text.check();
  await press(page, "Today");
  const sidebar = await page.getByRole("complementary").boundingBox();
  expect(sidebar?.x).toBeGreaterThan(500);
  await expect(page.getByRole("banner")).toHaveCount(0);
  const start = page.getByRole("button", { name: "Start rehearsing" });
  const partner = page.getByRole("button", { name: "OpenAI settings", exact: true });
  const action = await start.boundingBox();
  const selector = await partner.boundingBox();
  if (!action || !selector) throw new Error("Missing practice controls");
  expect(action.x + action.width).toBeLessThan(selector.x);
  await expect(start.locator("svg")).toHaveCSS("transform", "matrix(-1, 0, 0, 1, 0, 0)");
  const draft = page.getByRole("textbox", { name: "What do you want to say?" });
  await draft.fill(answer);
  await expect(draft).toHaveCSS("direction", "rtl");
  await press(page, "Practice");
  await page.getByRole("button", { name: /Ship or wait/ }).click();
  const close = await page.getByRole("button", { name: "End practice" }).boundingBox();
  expect(close?.x).toBeGreaterThan(92);
  await begin(page);
  await reply(page);
  await press(page, "End conversation");
  const seek = page.getByRole("slider", { name: "Playback position" });
  await expect(seek).toHaveCSS("direction", "ltr");
  await seek.press("ArrowRight");
  await expect(seek).toHaveValue("100");
  await expect(page.getByText("0:00 / 0:17")).toHaveCSS("direction", "ltr");
});

test("long labels and mixed-direction content fit the minimum window", async ({ page }) => {
  await page.setViewportSize({ width: 760, height: 580 });
  await openDesktop(page);
  await press(page, "Settings");
  await press(page, "Theme");
  await page.getByRole("switch", { name: "Larger text" }).check();
  await press(page, "Today");
  for (const dir of ["ltr", "rtl"]) {
    await page.locator("html").evaluate((root, value) => root.setAttribute("dir", value), dir);
    await page
      .getByRole("button", { name: /Start rehearsing|Ausdruck/ })
      .first()
      .evaluate((button) => {
        button.textContent = "Ausdruck und Betonung üben";
      });
    await page
      .getByRole("button", { name: /Practice call|محادثة/ })
      .first()
      .evaluate((button) => {
        button.textContent = "التدرب على محادثة جديدة";
      });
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
