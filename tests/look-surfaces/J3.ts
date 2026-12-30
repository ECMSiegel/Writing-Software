// J3: the header row of the Settings window (logo above; title and search on one line, the X in the corner; the tabs under it).
import { expect } from "@playwright/test";
import type { LookSurface } from "./types";

const surfaces: LookSurface[] = [
  {
    name: "settings-header",
    async open(page) {
      await page.goto("/");
      await page.locator(".library-display > .library-settings").click();
      await expect(page.getByRole("tablist", { name: "Settings tabs" })).toBeVisible();
    },
    checks: [
      // The logo, the title and the tab strip start on the dialog's one content edge (a tab's word keeps its own
      // inset inside the tab, as before).
      { kind: "edge", side: "left", of: "box", items: [".dialog-brand svg", ".dialog-head > h2", ".settings-nav", ".settings-nav [role='tab']:first-child"] },
      { kind: "centre", items: [".dialog-head > h2", ".dialog-head input.settings-search"] },
      // The search box ends where the tabs' line does.
      { kind: "edge", side: "right", of: "box", items: [".dialog-head input.settings-search", ".settings-nav"] },
      { kind: "rows", height: "control", items: [".dialog-head input.settings-search"] },
      { kind: "apart", items: [".dialog-brand svg", ".dialog-head > h2", ".dialog-head input.settings-search", ".dialog > .dialog-close", ".settings-nav"] },
      // Not the panel's rows (they scroll) nor a tab (its ring is drawn inside it; my-settings-tabs checks it).
      { kind: "inside", items: [".dialog-brand svg", ".dialog-head > h2", ".dialog-head input.settings-search", ".dialog > .dialog-close"] },
    ],
  },
];

export default surfaces;
