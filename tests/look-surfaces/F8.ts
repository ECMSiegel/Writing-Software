// F8: the page header and footer fields, open over their margins.
import { expect, type Page } from "@playwright/test";
import { settle } from "../pages-helpers";
import { open as openLabelled } from "./F7";
import type { LookCheck, LookSurface } from "./types";

async function open(page: Page, side: "header" | "footer") {
  await openLabelled(page);
  await page.locator(`.page-edge[data-page="0"][data-side="${side}"]`).dblclick({ force: true });
  const field = page.getByRole("textbox", { name: side === "header" ? "Page header" : "Page footer", exact: true });
  await expect(field).toBeFocused();
  await settle(page);

  // The words take the sheet's quiet text colour, as the label does, and so does the line at the margin.
  const [ink, line, muted] = await field.evaluate((el, side) => {
    const band = el.closest(".editor-paper")!.querySelector(`.page-edge[data-page="0"][data-side="${side}"]`)!;
    const probe = el.closest(".editor-paper")!.appendChild(document.createElement("span"));
    probe.style.color = "var(--page-muted)";
    const want = getComputedStyle(probe).color;
    probe.remove();
    const s = getComputedStyle(band);
    return [getComputedStyle(el).color, side === "header" ? s.borderBottomColor : s.borderTopColor, want];
  }, side);
  expect([ink, line]).toEqual([muted, muted]);
  await expect(page.locator(".editor-paper")).not.toContainText(/Page (header|footer)/);
}

const INPUT = ".page-edge-field input";

/** The field starts on the text column's left edge and sits on the middle of its margin. */
const checks: LookCheck[] = [
  { kind: "edge", side: "left", of: "box", items: [INPUT, ".writing-surface"] },
  { kind: "centre", items: [INPUT, ".page-edge.is-editing"] },
  { kind: "inside", items: [INPUT] },
];

const surfaces: LookSurface[] = [
  { name: "Page edges", open: (page) => open(page, "header"), checks },
  {
    name: "Page edges, footer",
    open: (page) => open(page, "footer"),
    checks: [...checks, { kind: "centre", items: [INPUT, '.page-label[data-page="0"][data-position="bottom-right"]'] }],
  },
  {
    name: "Page edges, custom page colour",
    async open(page) {
      await page.addInitScript(() => localStorage.setItem("folio.workspace.settings", JSON.stringify({
        ...JSON.parse(localStorage.getItem("folio.workspace.settings") ?? "{}"), "page.colour": "#222222",
      })));
      await open(page, "header");
    },
    checks,
  },
];

export default surfaces;
