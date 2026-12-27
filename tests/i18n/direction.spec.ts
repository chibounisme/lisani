import { expect, test } from "@playwright/test";
import { begin, hangUp, ready, reply } from "../support/conversation";
import { openDesktop, press } from "../support/desktop";
import { command, enlargeText } from "../support/features";
import { settle, yourTurn } from "../support/sessions";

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
  await settle(page);
  await yourTurn(page);
  await press(page, "Correct transcript");
  const transcript = page.getByRole("textbox", { name: "Transcript", exact: true });
  await transcript.fill(answer);
  await expect(transcript).toHaveCSS("direction", "rtl");
  await press(page, "Save changes");
  const quotation = page.locator(".moment-source .quotation");
  await expect(quotation).toHaveText(answer);
  await expect(quotation).toHaveCSS("direction", "rtl");
  await press(page, "Private reflection");
  const field = page.getByRole("textbox", { name: "Private note", exact: true });
  await field.fill(note);
  await expect(field).toHaveCSS("direction", "rtl");
  await press(page, "Save changes");
  await press(page, "Conversation");
  await press(page, "Back to history");
  await page.locator(".library-open").click();
  await yourTurn(page);
  await expect(quotation).toHaveText(answer);
  await expect(quotation).toHaveCSS("direction", "rtl");
  await press(page, "Private reflection");
  await expect(field).toHaveValue(note);
  await expect(field).toHaveCSS("direction", "rtl");
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain(answer);
});

test("mirroring keeps Mac controls clear and elapsed time aligned with the waveform", async ({
  page,
}) => {
  await page.setViewportSize({ width: 760, height: 580 });
  await ready(page);
  await page.locator("html").evaluate((root) => root.setAttribute("dir", "rtl"));
  await enlargeText(page);
  await press(page, "Practice");
  const sidebar = await page.getByRole("complementary").boundingBox();
  expect(sidebar?.x).toBeGreaterThan(500);
  await expect(page.getByRole("banner")).toHaveCount(0);
  const start = page.getByRole("button", { name: "Start", exact: true });
  const scenarios = page.getByRole("group", { name: "What would you like to practise?" });
  const action = await start.boundingBox();
  const field = await scenarios.boundingBox();
  if (!action || !field) throw new Error("Missing practice controls");
  expect(Math.abs(action.x - field.x)).toBeLessThanOrEqual(8);
  const selected = scenarios.locator("label:has(:checked)");
  const left = await selected.locator(".selected").boundingBox();
  const right = await selected.locator("svg").first().boundingBox();
  expect(left?.x).toBeLessThan(right?.x ?? 0);
  const toggle = await page.getByRole("button", { name: "Hide sidebar" }).boundingBox();
  expect(toggle?.x).toBe(80);
  await begin(page);
  await page.clock.runFor(2_700);
  await reply(page);
  await hangUp(page);
  const seek = page.getByRole("slider", { name: "Playback position" });
  await expect(seek).toHaveCSS("direction", "ltr");
  await seek.press("ArrowRight");
  await expect(seek).toHaveValue("1000");
  await expect(seek).toHaveAttribute("aria-valuetext", "0:01.0");
  const times = page.locator(".timeline-controls time");
  await expect(times.first()).toHaveText("0:01");
  await expect(times.first()).toHaveCSS("direction", "ltr");
  await expect(times.last()).toHaveCSS("direction", "ltr");
  expect((await times.first().boundingBox())?.x).toBeLessThan(
    (await times.last().boundingBox())?.x ?? 0,
  );
  await seek.press("ArrowLeft");
  await expect(seek).toHaveValue("0");
});

test("large Arabic type keeps the sidebar accessible without splitting labels", async ({
  page,
}) => {
  await ready(page, {}, {}, { appLanguage: "ar" });
  for (const width of [640, 760, 900, 1136]) {
    await page.setViewportSize({ width, height: 600 });
    for (const size of [15, 17, 28]) {
      await page.locator("html").evaluate((html, px) => {
        html.style.fontSize = `${px}px`;
      }, size);
      const sidebar = page.getByRole("complementary");
      const navigation = sidebar.getByRole("navigation");
      await expect(navigation.getByRole("button")).toHaveCount(7);
      await expect(navigation.getByRole("button", { name: "الإحصاءات" })).toBeVisible();
      const clipped = await sidebar.locator(".brand,button,nav span").evaluateAll((nodes) =>
        nodes
          .filter((node) => {
            if (!node.clientWidth) return false;
            const line = Number.parseFloat(getComputedStyle(node).lineHeight);
            return (
              node.scrollWidth > node.clientWidth + 1 ||
              (node.matches("nav span") && node.clientHeight > line + 1)
            );
          })
          .map((node) => node.textContent),
      );
      expect.soft(clipped, `${width}px at ${size}px`).toEqual([]);
      if (size <= 17) await expect(navigation.locator("span:visible")).toHaveCount(7);
    }
  }
});

test("the sidebar toggle stays clear of Mac controls with extra large text", async ({ page }) => {
  await openDesktop(page);
  await page.locator("html").evaluate((html) => {
    html.style.fontSize = "28px";
  });
  for (const width of [620, 760, 900, 1136]) {
    await page.setViewportSize({ width, height: 580 });
    const toggle = page.getByRole("button", { name: "Hide sidebar" });
    const box = await toggle.boundingBox();
    if (!box) throw new Error("Missing sidebar toggle");
    expect(box.x + box.width / 2).toBe(96);
    expect(box.y + box.height / 2).toBe(18);
    await toggle.click();
    await press(page, "Show sidebar");
    await expect(toggle).toBeFocused();
  }
});

for (const language of ["en", "ar"] as const) {
  test(`Start stays at the inline end and long labels fit in ${language}`, async ({ page }) => {
    await page.setViewportSize({ width: 760, height: 580 });
    await ready(page, {}, {}, { appLanguage: language });
    await enlargeText(page);
    const rtl = language === "ar";
    const submit = page.getByRole("main").locator('button[type="submit"]');
    await expect(submit).toHaveAccessibleName(rtl ? "ابدأ" : "Start");
    const controls = page.getByRole("group").filter({ has: page.getByRole("radio") });
    const field = await controls.boundingBox();
    if (!field) throw new Error("Missing practice scenarios");
    for (const label of [null, rtl ? "التدرب على محادثة جديدة" : "Ausdruck und Betonung üben"]) {
      if (label)
        await submit.evaluate((button, value) => {
          button.textContent = value;
        }, label);
      const action = await submit.boundingBox();
      if (!action) throw new Error("Missing Start action");
      const inset = rtl ? action.x - field.x : field.x + field.width - action.x - action.width;
      expect(Math.abs(inset)).toBeLessThanOrEqual(8);
    }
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
  });
}
