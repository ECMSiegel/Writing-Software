import type { Page } from "@playwright/test";

// Measures for the 0.7.0 baseline (card W0-B). Both read the page as it is; they change nothing.

export type TabStops = { count: number; stops: string[] };

/**
 * Every control a Tab key can land on, in DOM order. An element counts when it matches the selector,
 * its tabIndex is 0 or more, it is not disabled, it takes up room (getClientRects), its computed
 * visibility is not hidden and no ancestor is inert. Radios that share a name count once.
 * Each stop is written `<role or tag>:<aria-label or text, first 40 characters>`.
 */
export async function countTabStops(page: Page): Promise<TabStops> {
  return page.evaluate(() => {
    const selector = 'a[href], button, input, select, textarea, summary, iframe, [tabindex], [contenteditable="true"]';
    const stops: string[] = [];
    const radios = new Set<string>();
    for (const el of Array.from(document.querySelectorAll<HTMLElement>(selector))) {
      if (el.tabIndex < 0) continue;
      if ((el as HTMLButtonElement).disabled) continue;
      if (el.getClientRects().length === 0) continue;
      if (getComputedStyle(el).visibility === "hidden") continue;
      if (el.closest("[inert]")) continue;
      if (el instanceof HTMLInputElement && el.type === "radio" && el.name) {
        const key = `${el.form ? "form" : "page"}:${el.name}`;
        if (radios.has(key)) continue;
        radios.add(key);
      }
      const what = el.getAttribute("role") || el.tagName.toLowerCase();
      const label = (el.getAttribute("aria-label") || el.textContent || "").replace(/\s+/g, " ").trim().slice(0, 40);
      stops.push(`${what}:${label}`);
    }
    return { count: stops.length, stops };
  });
}

export type BarWidth = { groups: number; width: number; hasMore: boolean };

/**
 * The formatting bar's content width: the sum fitToolbar (src/Writer.tsx) makes. The first
 * `.writer > .format-bar` (or `.split-toolbar > .format-bar`), its `:scope > .toolbar-group`
 * children's offsetWidth, plus columnGap x (groups - 1), plus the bar's left and right padding.
 * `hasMore` is true when a button named "More formatting" is present.
 */
export async function formatBarContentWidth(page: Page): Promise<BarWidth> {
  const measured = await page.evaluate(() => {
    const bar = document.querySelector<HTMLElement>(".writer > .format-bar, .split-toolbar > .format-bar");
    if (!bar) return null;
    const style = getComputedStyle(bar);
    const groups = Array.from(bar.querySelectorAll<HTMLElement>(":scope > .toolbar-group"));
    const gap = parseFloat(style.columnGap) || 0;
    const width =
      groups.reduce((total, g) => total + g.offsetWidth, 0) +
      gap * Math.max(0, groups.length - 1) +
      parseFloat(style.paddingLeft) +
      parseFloat(style.paddingRight);
    return { groups: groups.length, width };
  });
  if (!measured) throw new Error("formatBarContentWidth: no .format-bar found");
  const hasMore = (await page.getByRole("button", { name: "More formatting", exact: true }).count()) > 0;
  return { ...measured, hasMore };
}
