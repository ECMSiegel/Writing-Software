import { expect, test, type Locator, type Page } from "@playwright/test";
import { textPdf } from "../src/research/pdf/testPdfs";

test.setTimeout(120_000);

const PHRASE = "the red lantern";
const PAGES = Array.from({ length: 12 }, (_, i) =>
  i === 1 || i === 4 || i === 8
    ? [`Page ${i + 1}`, `Here is ${PHRASE} on this page.`]
    : [`Page ${i + 1}`, "Plain filler text only."],
);

async function create(page: Page, title: string) {
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill(title);
  await page.getByRole("button", { name: "Save", exact: true }).click();
}

async function projectWithPdf(page: Page, title: string, fileName: string, bytes: Uint8Array): Promise<Locator> {
  await page.goto("/");
  await create(page, title);
  await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  await expect(page.locator(".research-panel")).toBeVisible();
  await page.getByRole("button", { name: "Enter manually" }).click();
  await page.getByLabel("Title", { exact: true }).fill("A local source");
  await page.getByLabel("Authors", { exact: true }).fill("Ada Example");
  await page.getByLabel("Year", { exact: true }).fill("2026");
  const source = page.locator(".source-item").filter({ hasText: "A local source" });
  await source.locator('.source-pdf-field input[type="file"]').setInputFiles({
    name: fileName,
    mimeType: "application/pdf",
    buffer: Buffer.from(bytes),
  });
  await source.locator("details.source-more").evaluate((el) => {
    (el as HTMLDetailsElement).open = true;
  });
  await expect(source.getByText(fileName, { exact: true })).toBeVisible();
  return source.getByRole("button", { name: "Open beside" });
}

const region = (page: Page, fileName: string) => page.locator(`[role="region"][aria-label="PDF: ${fileName}"]`);
const toolbar = (page: Page) => page.getByRole("navigation", { name: "PDF controls" });
const pageBox = (page: Page) => toolbar(page).getByRole("textbox", { name: "Page", exact: true });
const findBox = (page: Page) => toolbar(page).getByRole("textbox", { name: "Find in this PDF", exact: true });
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
  const geometry = await scroll.evaluate((el) => ({
    view: el.clientHeight,
    pages: [...el.querySelectorAll(".pdf-page")].slice(0, 3).map((p) => Math.round(p.getBoundingClientRect().height)),
  }));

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
  console.log(`PD-4 page-down view=${geometry.view} pageHeights=${geometry.pages.join(",")} scrollTops=${tops.join(",")} box=${values.join(",")}`);
  test.info().annotations.push({ type: "page-down-box", description: values.join(",") });
  for (let i = 1; i < values.length; i++) expect(values[i] - values[i - 1], `press ${i}: ${values.join(",")}`).toBeLessThanOrEqual(1);
  expect(values[values.length - 1]).toBe(12);

  await page.keyboard.press("Home");
  await settled();
  await expect(pageBox(page)).toHaveValue("1");
});
