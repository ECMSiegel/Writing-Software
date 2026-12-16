import { expect, test, type Page } from "@playwright/test";
import { create } from "./pages-helpers";
import { formatBarContentWidth } from "./helpers/baselineMeasures";

// TB-5: what the formatting bar measures, and which groups fold into More as the window narrows.
// The fold order is the groups' overflowRank order (src/toolbar/groups/*.tsx, with marks at rank 14 from TB-4).
const FOLD_ORDER = [
  "outline", "colour", "align", "view", "aids", "setup", "spacing", "indent",
  "insert", "lists", "link", "size", "font", "paragraph", "zoom", "marks",
];
// The groups left to right on the bar (their `order` numbers), without More, which sits between aids/setup and right.
const BAR_ORDER = [
  "history", "zoom", "paragraph", "font", "size", "marks", "colour", "align", "link",
  "insert", "lists", "indent", "spacing", "view", "outline", "aids", "setup", "right",
];
// A doctored list (marks back at rank 9) for showing the order assertion can fail.
const DOCTORED = [...FOLD_ORDER.filter((id) => id !== "marks")];
DOCTORED.splice(8, 0, "marks");
const EXPECTED = process.env.TB5_DOCTOR ? DOCTORED : FOLD_ORDER;

const WIDTHS = [1440, 1280, 1240, 1180, 1100, 1040, 980, 920, 862];

/** A group's fingerprint: its controls' accessible names and how many controls it holds. */
async function barGroups(page: Page) {
  return page.evaluate(() => {
    const bar = document.querySelector<HTMLElement>(".writer > .format-bar, .split-toolbar > .format-bar")!;
    const style = getComputedStyle(bar);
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
      room: bar.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight),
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

test("the formatting bar's width and what folds into More from 1440 down to 862", async ({ page }, testInfo) => {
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
  await page.getByRole("button", { name: "Page view", exact: true }).click();
  await settled(page);
  const continuous = await formatBarContentWidth(page);
  await page.getByRole("button", { name: "Page view", exact: true }).click();
  await settled(page);
  expect(pageView.hasMore).toBe(false);
  expect(Math.abs(pageView.width - continuous.width)).toBeLessThanOrEqual(40);

  const lines: string[] = [
    `content width, 2560 x 1415: Page view ${pageView.width} px, Continuous ${continuous.width} px, ${pageView.groups} groups`,
    "| window | sidebar | bar room | More holds (fold order, first folded first) |",
    "|---|---|---|---|",
  ];
  const sets: { folded: string[]; shown: boolean }[] = [];
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: 900 });
    await settled(page);
    const now = await barGroups(page);
    const hidden = BAR_ORDER.filter((id) => !now.prints.includes(fingerprint.get(id)!));
    const folded = FOLD_ORDER.filter((id) => hidden.includes(id));
    // Only groups of the fold list fold (history and right never do), and they fold in rank order from the front.
    expect(hidden.filter((id) => !FOLD_ORDER.includes(id))).toEqual([]);
    expect(hidden.length).toBe(folded.length);
    expect(folded).toEqual(EXPECTED.slice(0, folded.length));
    sets.push({ folded, shown: now.sidebar > 0 });
    lines.push(`| ${width} | ${now.sidebar ? now.sidebar + " px" : "tucked away"} | ${Math.round(now.room)} px | ${folded.join(", ") || "nothing"} |`);
  }
  console.log(lines.join("\n"));
  await testInfo.attach("bar-width-table.txt", { body: lines.join("\n"), contentType: "text/plain" });
  // While the sidebar is shown, a narrower window never folds fewer groups (a window narrow enough to tuck the sidebar away gives the bar its room back).
  const shown = sets.filter((s) => s.shown);
  for (let i = 1; i < shown.length; i++) expect(shown[i].folded.length).toBeGreaterThanOrEqual(shown[i - 1].folded.length);

  // The stop-and-ask case: the whole bar fitting in the 1440 room would be a bug in the bar, not in the table.
  await page.setViewportSize({ width: 1440, height: 900 });
  await settled(page);
  const at1440 = await barGroups(page);
  expect(at1440.prints.length, "at 1440 with the sidebar shown the whole bar fits: stop and ask").toBeLessThan(BAR_ORDER.length);

  // Where nothing folds with the sidebar shown at 270 px: start wide and narrow the window in steps of 6 px until More appears.
  let edge = 0;
  for (let width = 1700; width >= 1400; width -= 6) {
    await page.setViewportSize({ width, height: 900 });
    await settled(page);
    if ((await barGroups(page)).prints.length < BAR_ORDER.length) { edge = width; break; }
  }
  console.log(`nothing folds down to a window of about ${edge + 6} px (sidebar shown at 270 px); the first fold is at ${edge} px`);
  expect(edge, "More never appeared between 1700 and 1400 px").toBeGreaterThan(0);
  expect(edge + 6).toBeGreaterThan(1440);
});
