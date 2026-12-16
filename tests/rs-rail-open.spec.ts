import { test, expect, type Page } from "@playwright/test";
import { setPageView } from "./pages-helpers";

// RS-2: a click or Enter on a Research rail line opens that source (set, never toggled) and scrolls it into view
// inside `.research-body`; group, note and footnote lines only scroll. Nothing in the editor moves, nothing is saved.
// 1240 x 600 so that six closed sources overflow the body and the rail shows.
test.use({ viewport: { width: 1240, height: 600 } });

async function create(page: Page, title: string) {
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill(title);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await setPageView(page, false);
}

async function openResearch(page: Page) {
  await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  await expect(page.locator(".research-panel")).toBeVisible();
}

/** Adds `count` sources through the CSL JSON import (as tests/fp-research-rail.spec.ts). */
async function addSources(page: Page, count: number) {
  const items = Array.from({ length: count }, (_, i) => ({
    id: `s${i}`, type: "book", title: `Source number ${i + 1}`,
    author: [{ family: `Author${i + 1}`, given: "A." }], publisher: "Press", "publisher-place": "Place",
    issued: { "date-parts": [[2000 + i]] },
  }));
  await page.getByRole("button", { name: "Import file", exact: true }).click();
  await page.locator('input[aria-label^="Zotero"]').setInputFiles({
    name: "six.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(items)),
  });
  await page.getByRole("button", { name: "Add sources" }).click();
  await expect(page.locator("[data-research-row]")).toHaveCount(count);
}

const rail = (page: Page) => page.locator(".research-rail .spy-rail");
const toggle = (page: Page, n: number) => page.locator("button.source-toggle.row").nth(n);

/** The editor's own selection and the manuscript's scroll, plus every local-storage entry. */
const journey = (page: Page) =>
  page.evaluate(() => {
    const el = document.querySelector(".ProseMirror") as (HTMLElement & { editor?: { view: { state: { selection: { anchor: number; head: number } } } } }) | null;
    const sel = el?.editor?.view.state.selection;
    const scroller = document.querySelector<HTMLElement>(".writer-scroll");
    const store: Record<string, string | null> = {};
    for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i)!; store[k] = localStorage.getItem(k); }
    return { selection: sel ? `${sel.anchor}-${sel.head}` : "none", scroll: scroller?.scrollTop ?? -1, store };
  });

/** `journey` once saves have settled: two reads 300 ms apart agree (a save from the set-up may still be pending). */
async function settled(page: Page) {
  let last = JSON.stringify(await journey(page));
  await expect.poll(async () => {
    await page.waitForTimeout(300);
    const next = JSON.stringify(await journey(page));
    const same = next === last;
    last = next;
    return same;
  }, { timeout: 10_000 }).toBe(true);
  return journey(page);
}

/** The row's toggle is expanded, and the toggle and the top of its body are inside the body's visible box. */
async function expectOpenAndInView(page: Page, n: number) {
  const t = toggle(page, n);
  await expect(t).toHaveAttribute("aria-expanded", "true");
  const panelId = (await t.getAttribute("aria-controls"))!;
  await expect(page.locator(`[id="${panelId}"]`)).toBeVisible();
  await expect.poll(() =>
    page.evaluate((id) => {
      const view = document.querySelector(".research-body")!.getBoundingClientRect();
      const head = document.querySelector(`[aria-controls="${id}"]`)!.getBoundingClientRect();
      const body = document.getElementById(id)!.getBoundingClientRect();
      return head.top >= view.top - 1 && head.bottom <= view.bottom + 1 && body.top < view.bottom - 8;
    }, panelId),
  ).toBe(true);
}

async function sixSources(page: Page, title: string) {
  await page.goto("/");
  await create(page, title);
  await page.getByRole("textbox", { name: "Writing editor" }).fill("Some words to keep the caret in.");
  await openResearch(page);
  await addSources(page, 6);
  await expect(rail(page).locator(".spy-line")).toHaveCount(6);
  // The import leaves every source closed.
  for (let i = 0; i < 6; i++) await expect(toggle(page, i)).toHaveAttribute("aria-expanded", "false");
}

test("a click on source 4's rail line opens it and shows it inside the body", async ({ page }) => {
  await sixSources(page, "Rail open");
  const before = await settled(page);
  await rail(page).locator(".spy-line").nth(3).click();
  await expectOpenAndInView(page, 3);
  expect(await journey(page)).toEqual(before);
});

test("from the end of the body, a click on source 4's line opens it and scrolls back to it", async ({ page }) => {
  await sixSources(page, "Rail open end");
  await page.locator(".research-body").evaluate((el) => { el.scrollTop = el.scrollHeight; });
  await expect.poll(() => page.locator(".research-body").evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
  const before = await settled(page);
  await rail(page).locator(".spy-line").nth(3).click();
  await expectOpenAndInView(page, 3);
  expect(await journey(page)).toEqual(before);
});

test("with source 2 open, a click on source 4's line opens 4 and closes 2, as a row click would", async ({ page }) => {
  await sixSources(page, "Rail switch");
  await toggle(page, 1).click();
  await expect(toggle(page, 1)).toHaveAttribute("aria-expanded", "true");
  const before = await settled(page);
  await rail(page).locator(".spy-line").nth(3).click();
  await expectOpenAndInView(page, 3);
  await expect(toggle(page, 1)).toHaveAttribute("aria-expanded", "false");
  expect(await journey(page)).toEqual(before);
  // Set, never toggle: a second click leaves it open.
  await rail(page).locator(".spy-line").nth(3).click();
  await expectOpenAndInView(page, 3);
});

test("Enter on a focused rail line opens that source", async ({ page }) => {
  await sixSources(page, "Rail enter");
  const before = await settled(page);
  const mark = rail(page).locator(".spy-line").nth(3);
  await mark.focus();
  await expect(mark).toBeFocused();
  await page.keyboard.press("Enter");
  await expectOpenAndInView(page, 3);
  expect(await journey(page)).toEqual(before);
});

test("Notes: the Text-only notes line shows the group heading and its first control at once", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1240, height: 840 });
  await page.goto("/");
  await create(page, "Rail notes group");
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  await editor.fill("Some words to keep the caret in.");
  await openResearch(page);
  await page.getByRole("button", { name: "Notes", exact: true }).click();
  for (let i = 0; i < 5; i++) await page.getByRole("button", { name: "Add note", exact: true }).click();
  await editor.click();
  await page.keyboard.press("End");
  await page.getByRole("button", { name: "Insert footnote at cursor", exact: true }).click();
  await expect(page.locator(".research-group .footnote-item")).toHaveCount(1);
  await expect(rail(page).locator(".spy-line")).toHaveCount(7);
  const group = rail(page).locator('.spy-line[data-row-id="group:text-only-notes"]');
  await page.locator(".research-body").evaluate((el) => { el.scrollTop = 0; });
  const before = await settled(page);
  await group.click();
  await expect.poll(() =>
    page.evaluate(() => {
      const view = document.querySelector(".research-body")!.getBoundingClientRect();
      const heading = document.querySelector(".research-group > h3.research-subhead")!.getBoundingClientRect();
      const first = document.querySelector(".research-group .research-actions button")!.getBoundingClientRect();
      const inside = (r: DOMRect) => r.top >= view.top - 1 && r.bottom <= view.bottom + 1;
      return inside(heading) && inside(first);
    }),
  ).toBe(true);
  // A group line only scrolls: no source opens, nothing in the editor moves, nothing is saved.
  expect(await journey(page)).toEqual(before);
  await page.screenshot({ path: testInfo.outputPath("notes-text-only-group-1240x840-light.png") });
});
