// I1: the small Export box, with headings and a source (both ticks can be used) and on a project that has neither
// (both ticks greyed). The export specs open and seed their projects with the helpers here.
import { expect, type Page } from "@playwright/test";
import { openProjectWithEntry } from "../layout-helpers";
import type { LookSurface } from "./types";

export const exportBox = (page: Page) => page.getByRole("menu", { name: "Export" });
export const exportButton = (page: Page) => page.locator(".topbar").getByRole("button", { name: "Export", exact: true });

/** Opens the box and waits for it to take the focus, one frame after it opens. */
export async function openExportBox(page: Page) {
  await exportButton(page).click();
  await expect(exportBox(page).getByRole("menuitem").first()).toBeFocused();
}

/** Gives the open project's saved copy a heading and a source (`heading: false`: only the source), then reloads. */
export async function seedHeadingAndSource(page: Page, { heading = true } = {}) {
  await page.evaluate((heading) => {
    const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
    const project = JSON.parse(localStorage.getItem(key)!);
    project.entries[0].content = {
      type: "doc",
      content: [
        ...(heading ? [{ type: "heading", attrs: { level: 1 }, content: [{ type: "text", text: "A heading" }] }] : []),
        { type: "paragraph", content: [{ type: "text", text: "Some words under it." }] },
      ],
    };
    project.entries[0].text = (heading ? "A heading\n" : "") + "Some words under it.";
    project.research = { ...project.research, sources: [{ id: "book", kind: "book", title: "Crossings", authors: ["Anne Reed"], year: "1994" }] };
    localStorage.setItem(key, JSON.stringify(project));
    localStorage.setItem("folio.lastProject", project.id);
    localStorage.setItem("personal-word.restoreTabs", "true");
  }, heading);
  await page.reload();
  await expect(page.getByRole("textbox", { name: "Writing editor" })).toContainText("Some words under it.");
}

const checks: LookSurface["checks"] = [
  { kind: "edge", side: "left", of: "box", items: [".export-menu .tick-row input", ".export-menu .popover-item .row-label"] },
  { kind: "rows", height: "control", items: [".export-menu .tick-row", ".export-menu .popover-item"] },
  { kind: "apart", items: [".export-menu .tick-row", ".export-menu .popover-item", ".export-menu .menu-rule"] },
  { kind: "inside", items: [".export-menu", ".export-menu .tick-row", ".export-menu .popover-item"] },
];

const surfaces: LookSurface[] = [
  {
    name: "export-box",
    async open(page) {
      await openProjectWithEntry(page, "Look");
      await seedHeadingAndSource(page);
      await openExportBox(page);
    },
    checks,
  },
  {
    name: "export-box-empty",
    async open(page) {
      await openProjectWithEntry(page, "Look");
      await openExportBox(page);
      await expect(exportBox(page).getByRole("checkbox", { disabled: true })).toHaveCount(2);
    },
    checks,
  },
];

export default surfaces;
