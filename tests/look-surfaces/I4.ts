// I4: the PDF preview window, open on the real pages. Its column of small pages goes below the one width, so the
// checks here are of what stands at every width.
import { expect } from "@playwright/test";
import { openProjectWithEntry } from "../layout-helpers";
import { exportBox, openExportBox } from "./I1";
import type { LookSurface } from "./types";

const head = ".dialog-preview .dialog-head";

const surfaces: LookSurface[] = [
  {
    name: "export-preview",
    async open(page) {
      await openProjectWithEntry(page, "Look");
      await openExportBox(page);
      await exportBox(page).getByRole("menuitem", { name: "Preview PDF" }).click();
      await expect(page.locator(".preview-pages canvas").first()).toBeVisible({ timeout: 60_000 });
    },
    checks: [
      { kind: "apart", items: [`${head} button`, `${head} > h2`, `${head} .pdf-page-input`, `${head} .pdf-page-count`, ".dialog-preview .preview-pages"] },
      { kind: "inside", items: [".dialog-preview", `${head} button`, `${head} > h2`, `${head} .pdf-page-input`, ".dialog-preview .preview-pages"] },
      { kind: "edge", side: "left", of: "box", items: [".dialog-preview .dialog-brand svg", `${head} > button:first-child`] },
    ],
  },
];

export default surfaces;
