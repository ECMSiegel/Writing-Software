// W26's two seed surfaces: the project sidebar and the New project dialog.
import { expect } from "@playwright/test";
import { showTuckedSidebar } from "../helpers/settings";
import { openProjectWithEntry } from "../layout-helpers";
import type { LookSurface } from "./types";

const surfaces: LookSurface[] = [
  {
    name: "seed-sidebar",
    async open(page) {
      await openProjectWithEntry(page, "Look");
      await showTuckedSidebar(page);
    },
    checks: [
      { kind: "edge", side: "left", of: "ink", items: [
        ".sidebar .sidebar-title-row .project-switch span", ".sidebar .search > svg",
        ".sidebar .group-title > svg", ".sidebar .entry-main > svg",
      ] },
      // The upper rows. The bottom rows (Read to Settings) keep their own look, and Settings is shorter today.
      { kind: "rows", height: "row", items: [".sidebar-groups .group-heading", ".sidebar-groups .entry-main"] },
    ],
  },
  {
    name: "seed-dialog",
    async open(page) {
      await page.goto("/");
      await page.getByRole("button", { name: "Start new project" }).click();
      await page.getByRole("button", { name: "Blank", exact: true }).click();
      await expect(page.getByRole("dialog")).toBeVisible();
    },
    checks: [
      { kind: "edge", side: "left", of: "box", items: [".dialog-brand svg", ".dialog > h2", ".dialog input"] },
      { kind: "edge", side: "right", of: "box", items: [".dialog input", ".dialog-actions button:last-child"] },
      { kind: "apart", items: [".dialog-brand svg", ".dialog > h2", ".dialog > .dialog-close", ".dialog input", ".dialog-actions button"] },
      { kind: "inside", items: [".dialog", ".dialog-brand svg", ".dialog > h2", ".dialog > .dialog-close", ".dialog input", ".dialog-actions button"] },
    ],
  },
];

export default surfaces;
