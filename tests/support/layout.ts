import { expect, type Locator } from "@playwright/test";

export async function expectStableBox(
  element: Locator,
  before: Awaited<ReturnType<Locator["boundingBox"]>>,
) {
  const after = await element.boundingBox();
  if (!before || !after) throw new Error(`Missing layout bounds for ${element}`);
  const { y, ...bounds } = before;
  expect(after).toMatchObject(bounds);
  // WebKit can round a centered row by one layout unit when the microphone opens.
  expect(Math.abs(after.y - y)).toBeLessThanOrEqual(1 / 64);
}
