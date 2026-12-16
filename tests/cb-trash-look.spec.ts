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

test("Recently deleted: the question's buttons sit in a group named for the project, and the project's title stays in view", async ({ page }) => {
  const dialog = await openTrashWithLongTitle(page, 1280);
  const row = dialog.locator(".trash-item:not(.trash-head)").first();
  await dialog.getByRole("button", { name: "Delete now", exact: true }).first().click();
  await expect(row.locator(".trash-item-title")).toHaveText(LONG_TITLE);
  await expect(row.locator(".trash-question")).toHaveText("Send to the Mac's Trash?");
  const group = row.getByRole("group");
  await expect(group).toHaveAccessibleName(`Send to the Mac's Trash? ${LONG_TITLE}`);
  for (const name of ["Cancel", "Delete"]) {
    await expect(group.getByRole("button", { name, exact: true })).toBeVisible();
  }
});

const SHARED_PREFIX = "A".repeat(60);
const SHARED_A = `${SHARED_PREFIX} Alpha`;
const SHARED_B = `${SHARED_PREFIX} Beta`;

for (const size of [
  { width: 2560, height: 1415 },
  { width: 1240, height: 840 },
  { width: 900, height: 800 },
] as const) {
  test(`Recently deleted at ${size.width}x${size.height}: two projects sharing 60 characters stay distinct when asking`, async ({ page }, testInfo) => {
    await page.setViewportSize(size);
    for (const title of [SHARED_A, SHARED_B, "Short"]) {
      await create(page, title);
      await page.getByRole("button", { name: "Projects", exact: true }).click();
      await page.getByRole("button", { name: `Delete project ${title}` }).click();
    }
    await page.getByRole("button", { name: /Recently deleted \(3\)/ }).click();
    const dialog = page.getByRole("dialog", { name: "Recently deleted" });
    await expect(dialog).toBeVisible();

    for (const scheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      await page.screenshot({ path: testInfo.outputPath(`trash-shared-rest-${size.width}x${size.height}-${scheme}.png`) });
    }

    const rows = dialog.locator(".trash-item:not(.trash-head)");
    await expect(rows).toHaveCount(3);
    const rowA = rows.filter({ has: page.locator(`[title="${SHARED_A}"]`) });
    const rowB = rows.filter({ has: page.locator(`[title="${SHARED_B}"]`) });

    await rowA.getByRole("button", { name: "Delete now", exact: true }).click();
    await expect(rowA.locator(".trash-item-title")).toHaveAttribute("title", SHARED_A);
    await expect(rowA.locator(".trash-item-title")).toHaveText(SHARED_A);
    await expect(rowA.locator(".trash-question")).toHaveText("Send to the Mac's Trash?");
    const nameA = await rowA.getByRole("group").getAttribute("aria-labelledby");
    await expect(rowA.getByRole("group")).toHaveAccessibleName(`Send to the Mac's Trash? ${SHARED_A}`);

    for (const scheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      await page.screenshot({ path: testInfo.outputPath(`trash-shared-asking-a-${size.width}x${size.height}-${scheme}.png`) });
    }

    await rowB.getByRole("button", { name: "Delete now", exact: true }).click();
    await expect(rowB.locator(".trash-item-title")).toHaveAttribute("title", SHARED_B);
    await expect(rowB.locator(".trash-item-title")).toHaveText(SHARED_B);
    await expect(rowB.locator(".trash-question")).toHaveText("Send to the Mac's Trash?");
    const nameB = await rowB.getByRole("group").getAttribute("aria-labelledby");
    await expect(rowB.getByRole("group")).toHaveAccessibleName(`Send to the Mac's Trash? ${SHARED_B}`);
    expect(nameA).not.toBeNull();
    expect(nameB).not.toBeNull();

    for (const scheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      await page.screenshot({ path: testInfo.outputPath(`trash-shared-asking-b-${size.width}x${size.height}-${scheme}.png`) });
    }

    const shortRow = rows.filter({ has: page.locator('[title="Short"]') });
    await shortRow.getByRole("button", { name: "Delete now", exact: true }).click();
    await expect(shortRow.locator(".trash-question")).toHaveText("Send to the Mac's Trash?");
    await expect(shortRow.getByRole("group")).toHaveAccessibleName("Send to the Mac's Trash? Short");
    for (const scheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      await page.screenshot({ path: testInfo.outputPath(`trash-short-asking-${size.width}x${size.height}-${scheme}.png`) });
    }
  });
}
