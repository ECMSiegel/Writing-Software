// M2: a notice with its Undo, whole and off the footer. The pointer rests on Undo, so the notice waits.
import { expect } from "@playwright/test";
import { showTuckedSidebar } from "../helpers/settings";
import { openProjectWithEntry } from "../layout-helpers";
import type { LookSurface } from "./types";

const surfaces: LookSurface[] = [
  {
    name: "notice",
    async open(page) {
      await openProjectWithEntry(page, "Look");
      await showTuckedSidebar(page);
      await page.getByRole("button", { name: "New section", exact: true }).click();
      await page.getByLabel("Title", { exact: true }).fill("A section with a fairly long name, so that the notice is wide");
      await page.getByRole("button", { name: "Save", exact: true }).click();
      await expect(page.getByRole("dialog")).toHaveCount(0);
      await page.getByRole("button", { name: "Delete section", exact: true }).click();
      await page.locator(".notice").getByRole("button", { name: "Undo", exact: true }).hover();
    },
    checks: [
      { kind: "inside", items: [".notice > span", ".notice button"] },
      { kind: "apart", items: [".notice", ".pane-footer"] },
    ],
  },
];

export default surfaces;
