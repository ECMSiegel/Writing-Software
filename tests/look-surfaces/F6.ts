// F6: the note in the Text section about sections with a look of their own, and its button.
import { expect, type Page } from "@playwright/test";
import { openProjectWithEntry } from "../layout-helpers";
import type { LookSurface } from "./types";

const panel = ".research-aside[aria-label='Document setup']";
const note = `${panel} [data-doc-setup-field="handSet"]`;
const checks: LookSurface["checks"] = [
  { kind: "edge", side: "left", of: "ink", items: [`${panel} .panel-title`, `${panel} .row-label`, `${note} .quiet-note`, `${note} button`] },
  { kind: "apart", items: [`${panel} [data-doc-setup-field="hyphenate"]`, `${note} .quiet-note`, `${note} button`] },
  { kind: "inside", items: [`${note} .quiet-note`, `${note} button`] },
];

/** A section with words given a size by hand, and the document's size changed in this visit of the panel. */
async function open(page: Page, width?: number) {
  await openProjectWithEntry(page, "Look");
  await page.evaluate((px) => {
    const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
    const p = JSON.parse(localStorage.getItem(key)!);
    p.entries[0].content = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Twelve points.", marks: [{ type: "textFormat", attrs: { fontSize: "12pt" } }] }] }] };
    localStorage.setItem(key, JSON.stringify(p));
    if (px) localStorage.setItem("personal-word.asidePanelWidth", String(px));
  }, width ?? null);
  await page.reload();
  await page.getByRole("button", { name: "Document setup", exact: true }).click();
  const size = page.locator(`${panel} [data-doc-setup-field="fontSize"] input`);
  await size.fill("11");
  await size.press("Enter");
  await expect(page.locator(`${note} button`)).toBeVisible();
  await page.mouse.move(0, 0);
}

const surfaces: LookSurface[] = [
  { name: "Document setup with a hand-set note", open: (page) => open(page), checks },
  { name: "Document setup with a hand-set note at 260 px", open: (page) => open(page, 260), checks },
];

export default surfaces;
