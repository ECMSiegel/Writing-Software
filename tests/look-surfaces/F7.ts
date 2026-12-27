// F7: the header words at the top of each sheet, and the number and footer text at its foot.
import { expect, type Page } from "@playwright/test";
import { create, dense, seedBlocks, setPageView, settle } from "../pages-helpers";
import type { LookCheck, LookSurface } from "./types";

export async function open(page: Page) {
  await create(page, "Look labels");
  await page.evaluate(() => {
    const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
    const p = JSON.parse(localStorage.getItem(key)!);
    p.documentSettings = {
      ...(p.documentSettings ?? {}),
      pageNumbers: true, pageNumberPosition: "bottom-right", pageHeaderText: "Siegel", pageFooterText: "Draft",
    };
    localStorage.setItem(key, JSON.stringify(p));
  });
  await seedBlocks(page, dense(30));
  await setPageView(page, true);
  await expect.poll(() => page.locator(".page-sheet").count()).toBeGreaterThanOrEqual(2);
  await settle(page);
}

const on = (sheet: number, which: string) => `.page-label[data-page="${sheet}"]${which}`;
const HEADER = "[data-header]";
const FOOTER = "[data-footer]";
const NUMBER = '[data-position="bottom-right"]';

/** The header words and the footer text start on the text column's left edge; the two at the foot share a centre. */
const checks: LookCheck[] = [0, 1].flatMap((sheet): LookCheck[] => [
  { kind: "edge", side: "left", of: "box", items: [on(sheet, HEADER), on(sheet, FOOTER), ".writing-surface"] },
  { kind: "edge", side: "right", of: "box", items: [on(sheet, NUMBER), ".writing-surface"] },
  { kind: "centre", items: [on(sheet, FOOTER), on(sheet, NUMBER)] },
  { kind: "apart", items: [on(sheet, HEADER), on(sheet, FOOTER), on(sheet, NUMBER)] },
]);

const surfaces: LookSurface[] = [
  { name: "Page labels", open, checks },
  {
    name: "Page labels, custom page colour",
    async open(page) {
      await page.addInitScript(() => localStorage.setItem("folio.workspace.settings", JSON.stringify({
        ...JSON.parse(localStorage.getItem("folio.workspace.settings") ?? "{}"), "page.colour": "#222222",
      })));
      await open(page);
      // The labels take the sheet's own quiet text colour.
      const [label, muted] = await page.locator(".page-label").first().evaluate((el) => {
        const probe = el.parentElement!.appendChild(document.createElement("span"));
        probe.style.color = "var(--page-muted)";
        const want = getComputedStyle(probe).color;
        probe.remove();
        return [getComputedStyle(el).color, want];
      });
      expect(label).toBe(muted);
    },
    checks,
  },
];

export default surfaces;
