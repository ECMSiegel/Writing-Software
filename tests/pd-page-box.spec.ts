import { expect, test, type Page } from "@playwright/test";
import { textPdf } from "../src/research/pdf/testPdfs";
import { findBox, projectWithPdf, region, toolbar } from "./helpers/pdf";

test.setTimeout(120_000);

const PHRASE = "the red lantern";
const PAGES = Array.from({ length: 12 }, (_, i) =>
  i === 1 || i === 4 || i === 8
    ? [`Page ${i + 1}`, `Here is ${PHRASE} on this page.`]
    : [`Page ${i + 1}`, "Plain filler text only."],
);

const pageBox = (page: Page) => toolbar(page).getByRole("textbox", { name: "Page", exact: true });
const nextButton = (page: Page) => toolbar(page).getByRole("button", { name: "Next", exact: true });

test("page box reads 1 on open, follows find jumps to pages 2, 5, and 9, and still jumps when typed", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const open = await projectWithPdf(page, "PD-4 page box", "pages.pdf", await textPdf(PAGES));
  await open.click();
  await expect(region(page, "pages.pdf")).toBeVisible();
  await expect(pageBox(page)).toHaveValue("1");

  await findBox(page).fill(PHRASE);
  await findBox(page).press("Enter");
  await expect(toolbar(page).getByText("1 of 3", { exact: true })).toBeVisible();
  await expect(page.locator('.pdf-page[data-page-index="1"] [data-hit-current]')).toBeVisible();
  await expect(pageBox(page)).toHaveValue("2");

  await nextButton(page).click();
  await expect(toolbar(page).getByText("2 of 3", { exact: true })).toBeVisible();
  await expect(page.locator('.pdf-page[data-page-index="4"] [data-hit-current]')).toBeVisible();
  await expect(pageBox(page)).toHaveValue("5");

  await nextButton(page).click();
  await expect(toolbar(page).getByText("3 of 3", { exact: true })).toBeVisible();
  await expect(page.locator('.pdf-page[data-page-index="8"] [data-hit-current]')).toBeVisible();
  await expect(pageBox(page)).toHaveValue("9");

  // Typing a page number still lands on that page.
  await pageBox(page).fill("7");
  await pageBox(page).press("Enter");
  await expect(pageBox(page)).toHaveValue("7");
  await expect(page.locator('.pdf-page[data-page-index="6"] canvas')).toBeAttached();
});

test("Page Down moves the page box at most one page per press, ends at 12, and Home reads 1", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const open = await projectWithPdf(page, "PD-4 page down", "pages.pdf", await textPdf(PAGES));
  await open.click();
  const scroll = region(page, "pages.pdf");
  await expect(scroll).toBeVisible();
  await expect(pageBox(page)).toHaveValue("1");
  await expect(page.locator('.pdf-page[data-page-index="0"] canvas')).toBeAttached();

  // Waits until scrollTop reads the same twice in a row 100 ms apart (Page Down may animate).
  const settled = async () => {
    let last = Number.NaN;
    await expect
      .poll(
        async () => {
          const now = await scroll.evaluate((el) => el.scrollTop);
          const same = now === last;
          last = now;
          return same;
        },
        { intervals: [100] },
      )
      .toBe(true);
    return last;
  };
  await scroll.focus();
  const values = [Number(await pageBox(page).inputValue())];
  const tops = [await settled()];
  for (let press = 0; press < 60; press++) {
    await page.keyboard.press("PageDown");
    const top = await settled();
    const value = Number(await pageBox(page).inputValue());
    if (top === tops[tops.length - 1]) break; // the end: Page Down no longer scrolls
    values.push(value);
    tops.push(top);
  }
  for (let i = 1; i < values.length; i++) expect(values[i] - values[i - 1], `press ${i}: ${values.join(",")}`).toBeLessThanOrEqual(1);
  expect(values[values.length - 1]).toBe(12);

  await page.keyboard.press("Home");
  await settled();
  await expect(pageBox(page)).toHaveValue("1");
});
