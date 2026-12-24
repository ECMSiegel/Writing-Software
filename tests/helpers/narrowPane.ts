import type { Page } from "@playwright/test";

/** C12: drags the divider of a two-pane split as far left as it goes (the first pane's least share). */
export async function narrowFirstPane(page: Page): Promise<void> {
  // A window that was just resized ends a drag (A7): its resize event is let through first.
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
  const divider = (await page.getByRole("separator", { name: "Resize split view" }).boundingBox())!;
  const y = divider.y + divider.height / 2;
  await page.mouse.move(divider.x + divider.width / 2, y);
  await page.mouse.down();
  await page.mouse.move(0, y, { steps: 4 });
  await page.mouse.up();
}
