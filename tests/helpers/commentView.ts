import { expect, type Page } from "@playwright/test";
import { showTuckedSidebar } from "./settings";

/** Comment view on, by the sidebar's Comments row. */
export async function showComments(page: Page) {
  await showTuckedSidebar(page);
  const row = page.locator('.sidebar-bottom-groups .sidebar-group[data-group="comments"] .group-title');
  if ((await row.getAttribute("aria-pressed")) !== "true") await row.click();
  await expect(row).toHaveAttribute("aria-pressed", "true");
}

/** A comment's card, beside the page or in the one card, by words on it. */
export const commentCard = (page: Page, words: string) =>
  page.locator('.comment-layer article:not(.comment-measure *), .comment-single-card:not([data-state="closing"]) article').filter({ hasText: words });

/** To a comment's words: its dash on the rail (a split has one rail a pane), named by what the comment says. */
export async function goToPassage(page: Page, text: string) {
  await showComments(page);
  await page.locator(".comment-rail").getByRole("button", { name: `Go to ${text}` }).first().click();
}

/** How many comments are open, as the sidebar's row says it (also while the sidebar is tucked away). */
export const openCount = (page: Page) => page.locator('.sidebar-bottom-groups .sidebar-group[data-group="comments"] .row-value');

/** The comments as the browser version has saved them. */
export const savedComments = (page: Page): Promise<{ id: string; text: string; quote: string; entryId: string; resolved: boolean; anchor?: { from: number; to: number; status: string; lost?: true } }[]> =>
  page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("folio.preview.project."))
    .flatMap((k) => JSON.parse(localStorage.getItem(k)!).annotations ?? []));

/** Each saved comment of the stored project `p`: its words and place, how it was let go, or "section"; "stale" when its stamp is not its section's. */
export const notes = (p: any) =>
  (p.annotations ?? []).map((a: any) => {
    if (!a.anchor) return "section";
    const stale = a.anchor.entryRevision !== (p.entries.find((e: any) => e.id === a.entryId).contentRevision ?? 0) ? " stale" : "";
    return a.anchor.status === "attached" ? `${a.quote}@${a.anchor.from}${stale}` : a.anchor.lost ? `lost@${a.anchor.from}` : "detached";
  });

/** The drawn box of `words` (the `nth` time they stand), in px on screen; all NaN while they are not on the page. A zoomed page answers unzoomed in one of the engines. */
export const wordsBox = (page: Page, words: string, nth = 0) =>
  page.evaluate(({ words, nth }) => {
    const probe = document.createElement("div");
    probe.style.cssText = "position:absolute;visibility:hidden;width:100px;height:1px;zoom:0.5";
    document.body.append(probe);
    const unzoomed = probe.getBoundingClientRect().width > 75;
    probe.remove();
    let left = nth;
    for (const surface of document.querySelectorAll(".writing-surface")) {
      const walk = document.createTreeWalker(surface, NodeFilter.SHOW_TEXT);
      const nodes: Text[] = [];
      while (walk.nextNode()) nodes.push(walk.currentNode as Text);
      const text = nodes.map((n) => n.data).join("");
      let at = text.indexOf(words);
      while (at >= 0 && left-- > 0) at = text.indexOf(words, at + 1);
      if (at < 0) continue;
      for (const node of nodes) {
        if (at >= node.data.length) { at -= node.data.length; continue; }
        const range = document.createRange();
        range.setStart(node, at);
        range.setEnd(node, Math.min(node.data.length, at + words.length));
        let zoom = 1;
        for (let el: Element | null = surface; el; el = el.parentElement) zoom *= parseFloat(getComputedStyle(el).zoom) || 1;
        const k = unzoomed ? zoom : 1;
        const r = range.getBoundingClientRect();
        return { left: r.left * k, right: r.right * k, top: r.top * k, bottom: r.bottom * k };
      }
    }
    return { left: NaN, right: NaN, top: NaN, bottom: NaN };
  }, { words, nth });
