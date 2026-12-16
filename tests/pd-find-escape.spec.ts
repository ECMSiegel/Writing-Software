import { expect, test, type Locator, type Page } from "@playwright/test";
import { textPdf } from "../src/research/pdf/testPdfs";

const PHRASE = "the red lantern";
const PAGES = Array.from({ length: 12 }, (_, i) =>
  i === 1 || i === 4 || i === 8 ? [`Page ${i + 1}`, `Here is ${PHRASE} on this page.`] : [`Page ${i + 1}`, "Plain filler text only."],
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
const findBox = (page: Page) => toolbar(page).getByRole("textbox", { name: "Find in this PDF", exact: true });

async function openPdf(page: Page, title: string) {
  const open = await projectWithPdf(page, title, "find.pdf", await textPdf(PAGES));
  await open.click();
  await expect(region(page, "find.pdf")).toBeVisible();
  await expect(findBox(page)).toBeVisible();
}

async function expectRegionFocusedVisible(page: Page) {
  const reg = region(page, "find.pdf");
  const isActive = await reg.evaluate((el) => document.activeElement === el);
  expect(isActive).toBe(true);
  const focusVisible = await reg.evaluate((el) => el.matches(":focus-visible"));
  expect(focusVisible).toBe(true);
  const outlineStyle = await reg.evaluate((el) => getComputedStyle(el).outlineStyle);
  expect(outlineStyle).not.toBe("none");
}

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
});

test("Escape in find box with a match clears marks and returns focus to scroll region", async ({ page }) => {
  await openPdf(page, "Escape with match");
  await findBox(page).click();
  await page.keyboard.type(PHRASE);
  await page.keyboard.press("Enter");
  await expect(toolbar(page).getByText("1 of 3", { exact: true })).toBeVisible();
  await expect(page.locator("[data-hit-current]")).toHaveCount(1);

  await page.keyboard.press("Escape");
  await expect(page.locator("[data-hit-current], [data-hit]")).toHaveCount(0);
  await expect(findBox(page)).toHaveValue("");
  await expectRegionFocusedVisible(page);

  await page.keyboard.press("Shift+Tab");
  await expect(findBox(page)).toBeFocused();

  await page.keyboard.press("Escape");
  await expectRegionFocusedVisible(page);
});

test("Escape in empty find box moves focus to scroll region", async ({ page }) => {
  await openPdf(page, "Escape empty");
  await findBox(page).click();
  await expect(findBox(page)).toHaveValue("");

  await page.keyboard.press("Escape");
  await expectRegionFocusedVisible(page);

  await page.keyboard.press("Shift+Tab");
  await expect(findBox(page)).toBeFocused();

  await page.keyboard.press("Escape");
  await expectRegionFocusedVisible(page);
});
