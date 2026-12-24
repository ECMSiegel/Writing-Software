import { test, expect, type Page } from "@playwright/test";
import { setPageView } from "./pages-helpers";

test.use({ viewport: { width: 1280, height: 800 } });

async function create(page: Page, title: string) {
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill(title);
  await page.getByRole("button", { name: /^(Save|Create)$/ }).click();
  await setPageView(page, false);
}

async function openResearch(page: Page) {
  await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  await expect(page.locator(".research-panel")).toBeVisible();
}

/** Adds `count` sources the way a user would: through the CSL JSON import. */
async function addSources(page: Page, count: number) {
  const items = Array.from({ length: count }, (_, i) => ({
    id: `s${i}`,
    type: "book",
    title: `Source number ${i + 1}`,
    author: [{ family: `Author${i + 1}`, given: "A." }],
    publisher: "Press",
    "publisher-place": "Place",
    issued: { "date-parts": [[2000 + (i % 20)]] },
  }));
  await page.getByRole("button", { name: "Import file", exact: true }).click();
  await page.locator('input[aria-label^="Zotero"]').setInputFiles({
    name: "many.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(items)),
  });
  await page.getByRole("button", { name: "Add sources" }).click();
  await expect(page.locator("[data-research-row]")).toHaveCount(count);
}

const rail = (page: Page) => page.locator(".research-rail .spy-rail");

test("30 sources: a rail with 30 marks that follows the scroll and jumps on click", async ({ page }, testInfo) => {
  await page.goto("/");
  await create(page, "Rail sources");
  await openResearch(page);
  await addSources(page, 30);
  await expect(rail(page).locator(".spy-line")).toHaveCount(30);
  const active = () => rail(page).locator('.spy-line[data-state="active"]');
  const firstId = await page.locator("[data-research-row]").first().getAttribute("data-research-row");
  await expect(active()).toHaveAttribute("data-row-id", firstId!);

  await page.locator(".research-body").evaluate((el) => { el.scrollTop = el.scrollHeight / 2; });
  await expect.poll(async () => (await active().getAttribute("data-row-id")) !== firstId).toBe(true);

  const last = rail(page).locator(".spy-line").last();
  const lastId = await last.getAttribute("data-row-id");
  await last.click();
  await expect.poll(() =>
    page.evaluate((id) => {
      const row = document.querySelector(`[data-research-row="${id}"]`)!.getBoundingClientRect();
      const view = document.querySelector(".research-body")!.getBoundingClientRect();
      return row.bottom > view.top && row.top < view.bottom;
    }, lastId),
  ).toBe(true);
  await page.screenshot({ path: testInfo.outputPath("rail-30.png") });
});

test("3 sources that fit: no rail", async ({ page }) => {
  // L4: the Citations and notes block and the rules follow the list, so "fits" takes a taller window.
  await page.setViewportSize({ width: 1280, height: 1200 });
  await page.goto("/");
  await create(page, "Rail few");
  await openResearch(page);
  await addSources(page, 3);
  await expect(rail(page)).toHaveCount(0);
});

test("keyboard: the marks are reachable and Enter jumps", async ({ page }) => {
  await page.goto("/");
  await create(page, "Rail keys");
  await openResearch(page);
  await addSources(page, 30);
  const mark = rail(page).locator(".spy-line").nth(20);
  const id = await mark.getAttribute("data-row-id");
  await mark.focus();
  await expect(mark).toBeFocused();
  await page.keyboard.press("Enter");
  await expect.poll(() =>
    page.evaluate((rowId) => {
      const row = document.querySelector(`[data-research-row="${rowId}"]`)!.getBoundingClientRect();
      const view = document.querySelector(".research-body")!.getBoundingClientRect();
      return row.top >= view.top - 1 && row.top < view.bottom;
    }, id),
  ).toBe(true);
});

for (const scheme of ["light", "dark"] as const) {
  test(`the rail never covers a row's text at a 280 px wide panel (${scheme})`, async ({ page }, testInfo) => {
    await page.emulateMedia({ colorScheme: scheme });
    await page.goto("/");
    await create(page, "Rail narrow");
    await openResearch(page);
    await addSources(page, 30);
    await page.locator(".research-aside").evaluate((el) => { (el as HTMLElement).style.width = "280px"; });
    await expect(rail(page).locator(".spy-line")).toHaveCount(30);
    const railLeft = await rail(page).evaluate((el) => el.getBoundingClientRect().left);
    const textRight = await page.locator(".source-item").first().evaluate((li) => {
      const range = document.createRange();
      range.selectNodeContents(li);
      return Math.max(...[...range.getClientRects()].map((r) => r.right));
    });
    expect(textRight).toBeLessThanOrEqual(railLeft + 0.5);
    await page.screenshot({ path: testInfo.outputPath(`rail-280-${scheme}.png`) });
  });
}

test("Notes: a rail with a wider mark for the headed Text-only notes group", async ({ page }) => {
  await page.goto("/");
  await create(page, "Rail notes");
  await openResearch(page);
  await page.getByRole("button", { name: "Notes", exact: true }).click();
  for (let i = 0; i < 12; i++) await page.getByRole("button", { name: "Add note", exact: true }).click();
  await expect(rail(page).locator(".spy-line")).toHaveCount(13);
  const widths = await rail(page).locator(".spy-line").evaluateAll((els) =>
    els.map((el) => [el.getAttribute("data-row-id")!.startsWith("group:"), el.getBoundingClientRect().width] as const));
  const group = widths.find(([isGroup]) => isGroup)!;
  const note = widths.find(([isGroup]) => !isGroup)!;
  expect(group[1]).toBeGreaterThan(note[1]);
});
