import type { Page } from "@playwright/test";
import type { LookSurface } from "../../tests/look-surfaces/types";

// The pages outside the app have no Color palette to show: welcome.spec.ts looks at them.

/** As a first visitor: the config's "welcomed already" is taken away. */
async function firstVisit(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "Start new project" }).waitFor();
  await page.evaluate(() => { localStorage.removeItem("folio.web.welcomed"); sessionStorage.clear(); });
  await page.reload();
  await page.locator(".ProseMirror a").first().waitFor();
}

const surfaces: LookSurface[] = [
  {
    name: "welcome",
    open: firstVisit,
    checks: [{ kind: "inside", items: [".ProseMirror p", ".ProseMirror h2"] }],
  },
  {
    name: "about",
    async open(page) {
      await page.goto("/");
      await page.getByRole("button", { name: "Settings", exact: true }).first().click();
      await page.getByRole("button", { name: "About", exact: true }).scrollIntoViewIfNeeded();
    },
    checks: [
      { kind: "centre", items: [".settings-button:has-text(\"What's new\")", ".settings-button:has-text('About')"] },
      { kind: "rows", items: [".settings-button:has-text(\"What's new\")", ".settings-button:has-text('About')"], height: "control" },
      { kind: "apart", items: [".settings-button:has-text(\"What's new\")", ".settings-button:has-text('About')"] },
      { kind: "inside", items: [".settings-button:has-text('About')"] },
    ],
  },
];

export default surfaces;
