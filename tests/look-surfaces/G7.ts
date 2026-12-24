import { expect } from "@playwright/test";
import { openProjectWithEntry } from "../layout-helpers";
import { exportBox, openExportBox } from "./I1";
import type { LookSurface } from "./types";

const surfaces: LookSurface[] = [
  {
    name: "export-preview-font-note",
    async open(page) {
      await openProjectWithEntry(page, "Font note look");
      await page.evaluate(() => {
        const key = Object.keys(localStorage).find((item) => item.startsWith("folio.preview.project."))!;
        const project = JSON.parse(localStorage.getItem(key)!);
        project.documentSettings = { ...project.documentSettings, font: "Futura" };
        localStorage.setItem(key, JSON.stringify(project));
        localStorage.setItem("folio.lastProject", project.id);
      });
      await page.reload();
      await openExportBox(page);
      await exportBox(page).getByRole("menuitem", { name: "Preview PDF" }).click();
      await expect(page.locator(".preview-pages canvas").first()).toBeVisible({ timeout: 60_000 });
      await expect(page.locator(".preview-notes p.quiet-note").filter({ hasText: "The PDF will use" })).toBeVisible();
    },
    checks: [
      { kind: "inside", items: [".dialog-preview .preview-notes p.quiet-note"] },
      { kind: "apart", items: [".dialog-preview .dialog-head", ".dialog-preview .preview-notes", ".dialog-preview .preview-pages"] },
    ],
  },
];

export default surfaces;
