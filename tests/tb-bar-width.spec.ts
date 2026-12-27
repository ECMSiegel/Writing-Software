import { expect, test, type Page } from "@playwright/test";
import { create, togglePageView } from "./pages-helpers";
import { formatBarContentWidth } from "./helpers/baselineMeasures";

// TB-5: what the formatting bar measures, and which groups fold into More as the window narrows.
// The fold order is the groups' overflowRank order (src/toolbar/groups/*.tsx, with marks at rank 14 from TB-4).
const FOLD_ORDER = [
  "outline", "colour", "align", "aids", "spacing", "indent",
  "insert", "lists", "size", "font", "paragraph", "zoom", "marks",
];
// The groups left to right on the bar (their `order` numbers), without More, which sits between aids/setup and comment.
const BAR_ORDER = [
  "history", "zoom", "paragraph", "font", "size", "marks", "colour", "align",
  "insert", "lists", "indent", "spacing", "outline", "aids", "comment", "fragments",
];

const WIDTHS = [1440, 1280, 1240, 1180, 1100, 1040, 980, 920, 862];

/** A group's fingerprint: its controls' accessible names and how many controls it holds. */
async function barGroups(page: Page) {
  return page.evaluate(() => {
    const bar = document.querySelector<HTMLElement>(".writer > .format-bar, .split-toolbar > .format-bar")!;
    const groups = Array.from(bar.querySelectorAll<HTMLElement>(":scope > .toolbar-group"));
    const print = (g: HTMLElement) =>
      Array.from(g.querySelectorAll<HTMLElement>("[aria-label], [title], select, input, button"))
        .map((el) => el.getAttribute("aria-label") || el.getAttribute("title") || el.tagName)
        .join("|") + "#" + g.querySelectorAll("button, select, input").length;
    const sidebar = document.querySelector<HTMLElement>('aside[aria-label="Project sidebar"]');
    const rect = sidebar?.getBoundingClientRect();
    return {
      prints: groups
        .filter((g) => !g.querySelector('[aria-label="More formatting"]'))
        .map(print),
      sidebar: rect && rect.width > 0 && rect.right > 0 ? Math.round(rect.width) : 0,
    };
  });
}

async function settled(page: Page) {
  let last = "";
  await expect
    .poll(async () => {
      const now = JSON.stringify((await barGroups(page)).prints);
      const same = now === last;
      last = now;
      return same;
    }, { intervals: [250, 250, 250, 250], timeout: 10_000 })
    .toBe(true);
}

test("the formatting bar's width and what folds into More from 1440 down to 862", async ({ page }) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 2560, height: 1415 });
  await create(page, "Bar width");
  await expect(page.getByRole("toolbar", { name: "Formatting" })).toBeVisible();
  await settled(page);

  // Content width with every group, in Page view and then in Continuous view (the card's 40 px rule).
  const wide = await barGroups(page);
  expect(wide.prints).toHaveLength(BAR_ORDER.length);
  expect(new Set(wide.prints).size).toBe(BAR_ORDER.length); // every group has its own fingerprint
  const fingerprint = new Map(BAR_ORDER.map((id, i) => [id, wide.prints[i]]));
  const pageView = await formatBarContentWidth(page);
  await togglePageView(page);
  await settled(page);
  const continuous = await formatBarContentWidth(page);
  await togglePageView(page);
  await settled(page);
  expect(pageView.hasMore).toBe(false);
  expect(Math.abs(pageView.width - continuous.width)).toBeLessThanOrEqual(40);

  const sets: { folded: string[]; shown: boolean }[] = [];
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: 900 });
    await settled(page);
    const now = await barGroups(page);
    const hidden = BAR_ORDER.filter((id) => !now.prints.includes(fingerprint.get(id)!));
    const folded = FOLD_ORDER.filter((id) => hidden.includes(id));
    // Only groups of the fold list fold (history, comment and fragments never do), and they fold in rank order from the front.
    expect(hidden.filter((id) => !FOLD_ORDER.includes(id))).toEqual([]);
    expect(folded).toEqual(FOLD_ORDER.slice(0, folded.length));
    sets.push({ folded, shown: now.sidebar > 0 });
  }
  // While the sidebar is shown, a narrower window never folds fewer groups (a window narrow enough to tuck the sidebar away gives the bar its room back).
  const shown = sets.filter((s) => s.shown);
  for (let i = 1; i < shown.length; i++) expect(shown[i].folded.length).toBeGreaterThanOrEqual(shown[i - 1].folded.length);

  expect(sets[0].folded).toEqual([]);
});
