import { test, expect, type Page } from "@playwright/test";
import { create } from "./pages-helpers";
import { tabKey } from "./helpers/tab";

// RS-14 (RS-D23): a source row whose name is cut shows the whole name in the shared tip -- at once on keyboard focus,
// after a pointer rest -- and a name that fits shows none. The row stays closed; Escape hides only the tip.
// Folded in by the coordinator: a Used in "Go to" never wraps at a 260 px panel.

const SHARED = "Sediment Transport and Shoreline Change Across the"; // 50 characters
const LONG_A = `${SHARED} Northern Barrier Islands, 1950 to 2000`;
const LONG_B = `${SHARED} Southern Estuaries After the Great Storms`;
const panelOf = (page: Page) => page.locator(".research-panel");
const rowButton = (page: Page, n: number) => panelOf(page).locator(".source-item").nth(n).locator("> .source-toggle");
// The shared tip (the Look up and Zotero hints are role="tooltip" too, always in the page).
const tip = (page: Page) => page.locator('.overflow-tip[role="tooltip"]');

async function setUp(page: Page, title: string, panel: number) {
  await page.addInitScript((w) => localStorage.setItem("personal-word.asidePanelWidth", String(w)), panel);
  await page.goto("/");
  await create(page, title);
  await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  await expect(panelOf(page)).toBeVisible();
  await expect(page.locator(".research-aside")).toHaveCSS("width", `${panel}px`);
  const items = [
    { id: "a", type: "book", title: LONG_A, author: [{ family: "Lindqvist", given: "Maja" }], issued: { "date-parts": [[2004]] } },
    { id: "b", type: "book", title: LONG_B, author: [{ family: "Lindqvist", given: "Maja" }], issued: { "date-parts": [[2006]] } },
    { id: "c", type: "book", title: "Tides", author: [{ family: "Ng", given: "Bo" }], issued: { "date-parts": [[2010]] } },
  ];
  await panelOf(page).getByRole("button", { name: "Import file", exact: true }).click();
  await page.locator('input[aria-label^="Zotero"]').setInputFiles({ name: "three.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(items)) });
  await page.getByRole("button", { name: "Add sources" }).click();
  await expect(panelOf(page).locator(".source-item")).toHaveCount(3);
}

/** Keyboard focus on the n-th row button (Tab from the one before it, so the focus is a key focus). */
async function tabTo(page: Page, n: number) {
  if (n === 0) {
    await panelOf(page).getByRole("button", { name: "Import file", exact: true }).focus();
    for (let i = 0; i < 20; i++) {
      await page.keyboard.press(tabKey(page));
      if (await rowButton(page, 0).evaluate((el) => el === document.activeElement)) return;
    }
    throw new Error("row 1 not reached by Tab");
  }
  await rowButton(page, n - 1).focus();
  await page.keyboard.press(tabKey(page));
  await expect(rowButton(page, n)).toBeFocused();
}

test.describe("at a 260 px panel", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("a cut source name shows whole on focus and on rest; a name that fits shows none", async ({ page }) => {
    await setUp(page, "RS-14 tips", 260);
    // (a) The long titles are cut although each row fits the panel.
    for (const n of [0, 1]) {
      const fit = await rowButton(page, n).evaluate((row) => {
        const title = row.querySelector<HTMLElement>(".source-title")!;
        return { titleCut: title.scrollWidth > title.clientWidth, rowFits: row.scrollWidth <= row.clientWidth };
      });
      expect(fit, `row ${n + 1}`).toEqual({ titleCut: true, rowFits: true });
    }
    // (b) Tab to each long row: its own whole name at once, the row stays closed.
    await tabTo(page, 0);
    await expect(tip(page)).toHaveText(`Lindqvist -- ${LONG_A} (2004)`, { timeout: 300 });
    await expect(rowButton(page, 0)).toHaveAttribute("aria-expanded", "false");
    await tabTo(page, 1);
    await expect(tip(page)).toHaveText(`Lindqvist -- ${LONG_B} (2006)`, { timeout: 300 });
    await expect(rowButton(page, 1)).toHaveAttribute("aria-expanded", "false");
    // (e) Escape hides the tip; focus stays on the row.
    await page.keyboard.press("Escape");
    await expect(tip(page)).toHaveCount(0);
    await expect(rowButton(page, 1)).toBeFocused();
    // (d) The short row: none on focus or on hover.
    await tabTo(page, 2);
    await page.waitForTimeout(700);
    await expect(tip(page)).toHaveCount(0);
    await rowButton(page, 0).focus();
    await page.locator(".research-aside > header").click();
    const short = (await rowButton(page, 2).boundingBox())!;
    await page.mouse.move(short.x + 20, short.y + short.height / 2);
    await page.waitForTimeout(700);
    await expect(tip(page)).toHaveCount(0);
    // (c) A pointer rest of 600 ms on a long row shows it.
    const long = (await rowButton(page, 0).boundingBox())!;
    await page.mouse.move(long.x + 20, long.y + long.height / 2);
    await page.waitForTimeout(600);
    await expect(tip(page)).toHaveText(`Lindqvist -- ${LONG_A} (2004)`);
  });

  test("a Used in Go to stays on one line", async ({ page }) => {
    await setUp(page, "RS-14 go to", 260);
    // A section whose place lines are as long as RS-13's picture showed ("in Main text -- note 3 of 3").
    await page.getByRole("button", { name: "New section", exact: true }).click();
    await page.getByLabel("Title", { exact: true }).fill("Main text");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await page.locator(".sidebar .entry-main").filter({ hasText: /^Main text/ }).click();
    await expect(page.getByRole("button", { name: "Rename section" })).toHaveText("Main text");
    await expect(page.locator(".research-aside[inert]")).toHaveCount(0); // a leaving panel is not an open one
    if (!(await panelOf(page).isVisible())) await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
    const editor = page.getByRole("textbox", { name: "Writing editor", exact: true });
    await editor.click();
    await editor.pressSequentially("Evidence.");
    await rowButton(page, 0).click();
    for (let i = 0; i < 3; i++) {
      await editor.evaluate((el: any) => el.editor.commands.focus("end"));
      await panelOf(page).getByRole("button", { name: "Cite here", exact: true }).click();
    }
    const goTo = panelOf(page).locator(".used-in .footnote-where button");
    await expect(goTo).toHaveCount(3);
    await expect(panelOf(page).locator(".used-in .footnote-where .research-hint").last()).toContainText("of 3");
    for (const button of await goTo.all()) {
      await button.scrollIntoViewIfNeeded();
      const lines = await button.evaluate((el) => Math.round(el.getBoundingClientRect().height / parseFloat(getComputedStyle(el).lineHeight)));
      expect(lines, "Go to lines").toBe(1);
    }
  });
});

test("(f) at a 390 px panel and 2560 x 1415 a name that fits shows none", async ({ page }) => {
  await page.setViewportSize({ width: 2560, height: 1415 });
  await setUp(page, "RS-14 wide", 390);
  await tabTo(page, 2);
  await page.waitForTimeout(700);
  await expect(tip(page)).toHaveCount(0);
});

// SHOTS: 1440 x 900 at panel 260 first, then 2560 x 1415 at panel 390, light and dark: two long rows, one with its
// tip open by keyboard. Question: "Which of the two long sources is this tip naming?"
for (const scheme of ["light", "dark"] as const) {
  for (const [w, h, panel] of [[1440, 900, 260], [2560, 1415, 390]] as const) {
    test(`pictures: ${w}x${h} panel ${panel} ${scheme}`, async ({ page }, testInfo) => {
      await page.emulateMedia({ colorScheme: scheme });
      await page.setViewportSize({ width: w, height: h });
      await setUp(page, `RS-14 shots ${scheme}`, panel);
      await tabTo(page, 1);
      if (panel === 260) await expect(tip(page)).toBeVisible();
      await page.screenshot({ path: testInfo.outputPath(`row-tip-${w}x${h}-${panel}-${scheme}.png`) });
    });
  }
}
