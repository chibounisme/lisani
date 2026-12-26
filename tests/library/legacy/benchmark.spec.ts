import { expect, test } from "@playwright/test";
import { openDesktop, press } from "../../support/desktop";
import { enlargeText, stored } from "../../support/features";

function legacy(id: number, fields: Record<string, unknown> = {}) {
  return {
    id,
    createdMs: Date.UTC(2026, 1, id),
    summary: {
      exercise: "conversation-interview",
      language: "English",
      followUp: false,
      durationMs: 12_000,
      speechMs: 9000,
      gaps: 0,
      wpm: null,
      clarity: 2,
      ...fields,
    },
  };
}

test("earlier saved ratings and measured answers stay separate from whole-call stats", async ({
  page,
}) => {
  await openDesktop(page, {
    legacy: [
      legacy(1),
      legacy(2, {
        durationMs: 17_000,
        speechMs: 13_200,
        wpm: 42,
        gaps: 1,
        clarity: 3,
        ease: 1,
        findingWords: 2,
      }),
    ],
  });
  await press(page, "History");
  const rows = page.locator(".library-open");
  await rows.first().click();
  const table = page.getByRole("table", { name: "Speech analysis" });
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
  const ratings = page.getByRole("region", { name: "Your ratings" });
  for (const label of ["Yes", "Previous · Partly", "Partly", "Not yet"])
    await expect(ratings.getByText(label, { exact: true })).toBeVisible();
  await press(page, "Back to history");
  await rows.last().click();
  await expect(table.getByRole("columnheader")).toHaveCount(2);
  await press(page, "Delete");
  await press(page, "Delete practice");
  await expect(rows).toHaveCount(1);
  await rows.click();
  await expect(page.getByText("Previous · Partly")).toHaveCount(0);
  await expect(table.getByRole("columnheader")).toHaveCount(2);
  await press(page, "Stats");
  await expect(page.getByText("Practise a scenario twice to compare calls")).toBeVisible();
  expect(await stored(page, "review_call")).toBeNull();
});

test("follow-ups compare only with the same role and language", async ({ page }) => {
  await page.setViewportSize({ width: 760, height: 580 });
  await openDesktop(page, {
    legacy: [
      legacy(1, { language: "Arabic", followUp: true, durationMs: 19_000 }),
      legacy(2, { language: "Arabic", durationMs: 14_000 }),
      legacy(3, { followUp: true, durationMs: 16_000 }),
      legacy(4, { language: "Arabic", followUp: true, durationMs: 20_000 }),
    ],
  });
  await enlargeText(page);
  await press(page, "History");
  await page.locator(".library-open").first().click();
  const table = page.getByRole("table", { name: "Speech analysis" });
  await expect(table.getByRole("columnheader")).toHaveCount(3);
  await expect(table.getByText("19.0 s")).toBeVisible();
  await expect(table.getByText(/14\.0 s|16\.0 s/)).toHaveCount(0);
});

for (const fields of [
  { exercise: "conversation-personal" },
  { exercise: "conversation-call" },
  { language: "Mixed" },
  { language: "Unknown" },
]) {
  test(`ambiguous previous call does not imply a comparison for ${Object.values(fields)[0]}`, async ({
    page,
  }) => {
    await openDesktop(page, { legacy: [legacy(1, fields), legacy(2, fields)] });
    await press(page, "History");
    await page.locator(".library-open").first().click();
    await expect(
      page.getByRole("table", { name: "Speech analysis" }).getByRole("columnheader"),
    ).toHaveCount(2);
    await expect(page.getByText("Previous · Partly")).toHaveCount(0);
  });
}

test("a failed call list can be retried without hiding readable earlier practices", async ({
  page,
}) => {
  await openDesktop(page, { legacy: [legacy(1)] });
  await page.evaluate(() => sessionStorage.setItem("archiveFailure", "archive_list"));
  await press(page, "History");
  await expect(page.getByRole("alert")).toBeVisible();
  const row = page.locator(".library-open");
  await row.click();
  await expect(page.getByRole("table", { name: "Speech analysis" })).toBeVisible();
  await press(page, "Back to history");
  await page.evaluate(() => sessionStorage.removeItem("archiveFailure"));
  await press(page, "Try again");
  await expect(page.getByRole("alert")).toHaveCount(0);
  await expect(row).toHaveCount(1);
});
