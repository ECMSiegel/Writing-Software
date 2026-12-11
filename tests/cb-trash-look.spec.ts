import { expect, test, type Page } from "@playwright/test";
import { create } from "./pages-helpers";

// CB-5: the "Delete now" question keeps the row's height, and the Words heading lines up with its numbers.

const LONG_TITLE = "Long title Long title Long title Long title Long title Long title";

async function openTrashWithLongTitle(page: Page, width: number) {
  await page.setViewportSize({ width, height: 800 });
  await create(page, LONG_TITLE);
  await page.getByRole("button", { name: "Projects", exact: true }).click();
  await page.getByRole("button", { name: `Delete project ${LONG_TITLE}` }).click();
  await page.getByRole("button", { name: /Recently deleted \(1\)/ }).click();
  const dialog = page.getByRole("dialog", { name: "Recently deleted" });
  await expect(dialog).toBeVisible();
  return dialog;
}

const textRight = (locator: ReturnType<Page["locator"]>) =>
  locator.evaluate((el) => {
    const r = document.createRange();
    r.selectNodeContents(el);
    return r.getBoundingClientRect().right;
  });

for (const width of [900, 1280]) {
  test(`Recently deleted at ${width} px: asking Delete now does not change the row height`, async ({ page }, testInfo) => {
    const dialog = await openTrashWithLongTitle(page, width);
    const row = dialog.locator(".trash-item:not(.trash-head)").first();
    const before = (await row.boundingBox())!.height;
    await dialog.getByRole("button", { name: "Delete now", exact: true }).first().click();
    await expect(row).toContainText("Mac's Trash?");
    const after = (await row.boundingBox())!.height;
    expect(Math.round(after)).toBe(Math.round(before));
    await testInfo.attach("row-heights", { body: `before ${before} after ${after}` });
    for (const scheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      await page.screenshot({ path: testInfo.outputPath(`trash-asking-${width}-${scheme}.png`) });
    }
  });

  test(`Recently deleted at ${width} px: the Words heading lines up with the numbers`, async ({ page }, testInfo) => {
    const dialog = await openTrashWithLongTitle(page, width);
    const heading = await textRight(dialog.locator(".trash-head .trash-words"));
    const number = await textRight(dialog.locator(".trash-item:not(.trash-head) .trash-words").first());
    const acts = await dialog.locator(".trash-item:not(.trash-head) .trash-act").evaluateAll((els) => els.map((el) => [Math.round(el.getBoundingClientRect().width), Math.round(el.getBoundingClientRect().right)]));
    await testInfo.attach("words-columns", { body: `heading ${heading} number ${number} acts ${JSON.stringify(acts)}` });
    expect(Math.abs(heading - number)).toBeLessThanOrEqual(1);
    for (const scheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      await page.screenshot({ path: testInfo.outputPath(`trash-rest-${width}-${scheme}.png`) });
    }
  });
}

test("Recently deleted: the question's buttons sit in a group named for the project, and the visible text is unchanged", async ({ page }) => {
  const dialog = await openTrashWithLongTitle(page, 1280);
  const row = dialog.locator(".trash-item:not(.trash-head)").first();
  await dialog.getByRole("button", { name: "Delete now", exact: true }).first().click();
  await expect(row.locator(".trash-item-title")).toHaveText("Send to the Mac's Trash?");
  const group = row.getByRole("group");
  await expect(group).toHaveAccessibleName(`Send to the Mac's Trash? ${LONG_TITLE}`);
  for (const name of ["Cancel", "Delete"]) {
    await expect(group.getByRole("button", { name, exact: true })).toBeVisible();
  }
});
