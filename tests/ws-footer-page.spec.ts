import { expect, test, type Page, type TestInfo } from "@playwright/test";
import { create, dense, para, seedBlocks, setPageView, setZoom, settle } from "./pages-helpers";

// WS-5 (0.7.0, ledger WS-i, default W8): the footer's "Section page n of m" is the page whose sheet lies under
// the vertical middle of the scroll area; the gap between sheets counts as the page above. Each reading scrolls
// `.writer-scroll` so its middle sits a few px inside a sheet (measured from the drawn sheets, not computed from
// the formula under test), then reads the footer's `Page count`.

/** The scroll area's middle is `dy` px below the top of sheet `n` (1-based; negative dy: above it). */
async function middleAt(page: Page, n: number, dy: number) {
  const place = await page.evaluate(
    ([sheet, delta]) => {
      const scroller = document.querySelector<HTMLElement>(".writer-scroll")!;
      const sheets = scroller.querySelectorAll(".page-sheet");
      const top = () => sheets[sheet - 1].getBoundingClientRect().top;
      const middle = scroller.getBoundingClientRect().top + scroller.clientTop + scroller.clientHeight / 2;
      scroller.scrollTop += top() + delta - middle;
      // Measured again two frames later, after anything that moves the view after a scroll (FX-11's zoom hold).
      return new Promise<{ offBy: number; pageOneShowing: boolean; viewHeight: number }>((resolve) =>
        requestAnimationFrame(() =>
          requestAnimationFrame(() => {
            const first = sheets[0].getBoundingClientRect();
            resolve({
              offBy: top() + delta - middle,
              pageOneShowing: first.bottom > scroller.getBoundingClientRect().top + scroller.clientTop,
              viewHeight: scroller.clientHeight,
            });
          }),
        ),
      );
    },
    [n, dy] as const,
  );
  expect(Math.abs(place.offBy), "the middle landed where asked").toBeLessThan(2);
  return place;
}

const pageCount = (page: Page) => page.locator('[aria-label="Page count"]').first();

/** Three readings: page 2 just under the middle (page 1 still showing), page 1 under it, the end. */
async function threeReadings(page: Page, label: string, testInfo?: TestInfo) {
  const sheet = page.locator(".page-sheet");
  await expect(sheet).toHaveCount(3);
  const two = await middleAt(page, 2, 8);
  expect(two.pageOneShowing, `${label}: page 1 is still partly in view`).toBe(true);
  await expect(pageCount(page), `${label}: page 2 under the middle (view ${two.viewHeight} px)`).toHaveText("Section page 2 of 3");
  if (testInfo) await page.screenshot({ path: testInfo.outputPath(`ws5-page2-middle-${label}.png`) });
  const one = await page.evaluate(() => {
    const s = document.querySelectorAll(".page-sheet");
    return s[0].getBoundingClientRect().height - 8;
  });
  await middleAt(page, 1, one);
  await expect(pageCount(page), `${label}: page 1 under the middle`).toHaveText("Section page 1 of 3");
  await page.locator(".writer-scroll").first().evaluate((el) => (el.scrollTop = el.scrollHeight));
  await expect(pageCount(page), `${label}: scrolled to the end`).toHaveText("Section page 3 of 3");
}

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
});

test("1240 x 840: the footer names the page under the middle of the view, at 100% and at 150%", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1240, height: 840 });
  await create(page, "Footer page");
  await seedBlocks(page, dense(22));
  await setPageView(page, true);
  await threeReadings(page, "1240-100", testInfo);
  await setZoom(page, 150);
  // FX-11 holds the view's place for a few frames after a zoom change: let it finish before scrolling.
  await settle(page);
  await threeReadings(page, "1240-150");
});

test("a table that runs from page 1 onto page 2: its rows on page 2 under the middle read page 2", async ({ page }) => {
  await page.setViewportSize({ width: 1240, height: 840 });
  await create(page, "Footer table");
  const row = (k: number) => ({
    type: "tableRow",
    content: [`Row ${k}`, `Cell B${k}`, `Cell C${k}`].map((text) => ({ type: "tableCell", content: [para(text)] })),
  });
  await seedBlocks(page, [
    ...dense(7),
    { type: "table", content: Array.from({ length: 30 }, (_, i) => row(i + 1)) },
    ...dense(6),
  ]);
  await setPageView(page, true);
  await expect(page.locator(".page-sheet")).toHaveCount(3);
  // A row of the table that sits on page 2, a little below page 2's top.
  const dy = await page.evaluate(() => {
    const sheet = document.querySelectorAll(".page-sheet")[1].getBoundingClientRect();
    const rows = [...document.querySelectorAll(".ProseMirror table tr")].map((r) => r.getBoundingClientRect());
    const onOne = rows.some((r) => r.bottom <= sheet.top);
    const firstOnTwo = rows.find((r) => r.top >= sheet.top);
    return onOne && firstOnTwo ? firstOnTwo.top - sheet.top + firstOnTwo.height / 2 : null;
  });
  expect(dy, "the table has rows on page 1 and on page 2").not.toBeNull();
  await middleAt(page, 2, dy!);
  await expect(pageCount(page)).toHaveText("Section page 2 of 3");
});

test("a fitted pane (1440 x 900 with Research): the same three readings", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await create(page, "Footer fitted");
  await seedBlocks(page, dense(22));
  await setPageView(page, true);
  await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  await expect(page.locator(".research-aside")).toBeVisible();
  // The page is drawn smaller than the zoom says (Letter is 816 px wide at 100%).
  await expect
    .poll(() => page.locator(".editor-paper").first().evaluate((el) => el.getBoundingClientRect().width / 816))
    .toBeLessThan(0.995);
  await threeReadings(page, "1440-research");
});

test("2560 x 1415: page 2 under the middle reads page 2 (picture)", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 2560, height: 1415 });
  await create(page, "Footer wide");
  await seedBlocks(page, dense(22));
  await setPageView(page, true);
  await expect(page.locator(".page-sheet")).toHaveCount(3);
  const two = await middleAt(page, 2, 8);
  expect(two.pageOneShowing).toBe(true);
  await expect(pageCount(page), `page 2 under the middle (view ${two.viewHeight} px)`).toHaveText("Section page 2 of 3");
  await page.screenshot({ path: testInfo.outputPath("ws5-page2-middle-2560.png") });
});
