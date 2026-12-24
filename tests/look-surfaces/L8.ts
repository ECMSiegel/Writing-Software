// L8: the sun button in the PDF toolbar and its Brightness popover.
import { expect, type Page } from "@playwright/test";
import { showTuckedSidebar } from "../helpers/settings";
import { textPdf } from "../../src/research/pdf/testPdfs";
import type { LookSurface } from "./types";

const toolbar = ".pdf-toolbar";
const sun = `${toolbar} .pdf-brightness`;
const dialog = '[role="dialog"][aria-label="Brightness"]';

async function openPdfBrightness(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill("Look brightness");
  await page.getByRole("button", { name: /^(Save|Create)$/ }).click();
  await showTuckedSidebar(page);
  await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  await expect(page.locator(".research-panel")).toBeVisible();
  await page.getByRole("button", { name: "Enter manually" }).click();
  await page.getByLabel("Title", { exact: true }).fill("A source");
  const source = page.locator(".source-item").filter({ hasText: "A source" });
  const bytes = await textPdf([["Page one", "A line of text."]]);
  await source.locator('.source-pdf-field input[type="file"]').setInputFiles({
    name: "look.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from(bytes),
  });
  await source.locator("details.source-more").evaluate((el) => {
    (el as HTMLDetailsElement).open = true;
  });
  await expect(source.getByText("look.pdf", { exact: true })).toBeVisible();
  await source.getByRole("button", { name: "Open beside" }).click();
  await expect(page.locator('[role="region"][aria-label="PDF: look.pdf"]')).toBeVisible();
  await page.locator(sun).click();
  await expect(page.locator(dialog)).toBeVisible();
  await page.locator(`${dialog} input[type="range"]`).fill("0.6");
  await expect(page.locator(".pdf-viewer")).toHaveAttribute("data-dimmed", "true");
}

const surfaces: LookSurface[] = [
  {
    name: "pdf-brightness",
    open: openPdfBrightness,
    checks: [
      { kind: "centre", items: [
        `${toolbar} button[aria-label="Zoom out"] svg`,
        `${toolbar} button[aria-label="Zoom in"] svg`,
        `${toolbar} button[aria-label="Fit width"] svg`,
        `${sun} svg`,
      ] },
      { kind: "apart", items: [`${toolbar} button[aria-label="Fit width"]`, sun] },
      { kind: "apart", items: [`${dialog} button`, `${dialog} input[type="range"]`] },
      { kind: "inside", items: [
        sun,
        dialog,
        `${dialog} button`,
        `${dialog} input[type="range"]`,
        `${dialog} .settings-value`,
      ] },
    ],
  },
];

export default surfaces;
