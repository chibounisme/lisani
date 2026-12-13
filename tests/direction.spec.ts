import { expect, test } from "@playwright/test";
import { openDesktop, press } from "./desktop";
import { command } from "./features";

const answer = "اقتراحي أن نراجع الطلب رقم A-42 عند 10:30.";
const note = "מחר אבדוק את Ticket 42.";

test("the speaker can write, correct and save mixed-direction answers in an English window", async ({
  page,
}) => {
  await openDesktop(page);
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await press(page, "Settings");
  await page.getByLabel("Speaking language").selectOption("any");
  await command(page, "rehearsal");
  await page.getByLabel("What’s happening?").fill("غَدًا لَدَيَّ مُقَابَلَةُ عَمَلٍ.");
  await page.getByLabel("Who’s listening?").fill("فريق الهندسة");
  await page.getByLabel("What do you want to happen?").fill("نحدد موعدًا آخر.");
  await expect(page.getByLabel("Who’s listening?")).toHaveCSS("direction", "rtl");
  await press(page, "Begin rehearsal");
  const heading = page.getByRole("heading", { level: 1 });
  await expect(heading).toHaveCSS("direction", "rtl");
  await expect(heading).toHaveCSS("letter-spacing", "normal");
  expect(await heading.evaluate((el) => el.scrollHeight <= el.clientHeight + 1)).toBe(true);
  await press(page, "Continue without recording");
  await page.getByRole("textbox").fill(answer);
  await expect(page.getByRole("textbox")).toHaveCSS("direction", "rtl");
  await press(page, "Continue");
  await press(page, "Edit transcript");
  await expect(page.getByRole("textbox")).toHaveCSS("direction", "rtl");
  await press(page, "Use correction");
  await press(page, "Ask a follow-up");
  await press(page, "Continue without recording");
  await press(page, "Continue");
  await press(page, "Answer");
  await expect(page.getByText(answer, { exact: true })).toHaveCSS("direction", "rtl");
  await expect(page.getByText("Wording and grammar")).toHaveCount(0);
  await press(page, "Finish");
  await page.getByLabel("Keep the text of this answer").check();
  await page.getByText("Reflect on this answer").click();
  await page.getByLabel(/Save a private note/).fill(note);
  await expect(page.getByLabel(/Save a private note/)).toHaveCSS("direction", "rtl");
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
  await openDesktop(page, { mac: true });
  await page.locator("html").evaluate((root) => root.setAttribute("dir", "rtl"));
  await press(page, "Settings");
  const text = page.getByRole("switch", { name: "Larger text" });
  await text.check();
  await press(page, "Today");
  const sidebar = await page.getByRole("complementary").boundingBox();
  expect(sidebar?.x).toBeGreaterThan(500);
  const toggle = await page.getByRole("button", { name: "Hide sidebar" }).boundingBox();
  expect(toggle?.x).toBeGreaterThan(92);
  const banner = page.locator(".hero");
  const background = await banner.evaluate((el) => getComputedStyle(el, "::before").transform);
  expect(background).toBe("matrix(-1, 0, 0, 1, 0, 0)");
  const bounds = await banner.boundingBox();
  const start = await page.getByRole("button", { name: "Start practice" }).boundingBox();
  if (!bounds || !start) throw new Error("Missing practice controls");
  expect(start.x).toBeGreaterThan(bounds.x + bounds.width / 2);
  await press(page, "Start practice");
  const close = await page.getByRole("button", { name: "End practice" }).boundingBox();
  expect(close?.x).toBeGreaterThan(92);
  await press(page, "Start speaking");
  await press(page, "Done speaking");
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
  await page.getByRole("switch", { name: "Larger text" }).check();
  await press(page, "Today");
  for (const dir of ["ltr", "rtl"]) {
    await page.locator("html").evaluate((root, value) => root.setAttribute("dir", value), dir);
    await page
      .getByRole("button", { name: /Start practice|Ausdruck/ })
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
