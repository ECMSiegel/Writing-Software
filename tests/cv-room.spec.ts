import { expect, test, type Page } from "@playwright/test";
import { pageLeft } from "../src/app/pageLeft";
import { CARD_NEED, fitWorkspace } from "../src/app/workspaceFit";
import { CARD_MIN, FLOAT_GAP } from "../src/components/floating";
import { editorCaughtUp } from "./editor-sync";
import { seedComments } from "./helpers/commentFixtures";
import { putComments } from "./helpers/longComments";
import { seedSections } from "./helpers/sectionScroll";
import { showTuckedSidebar } from "./helpers/settings";

// C12: what the comment cards do at real window widths (PLAN "The room rule"; US Letter at 100%). The widths are
// compared with the card's own table, not with fitWorkspace.

type Mode = "wide" | "slim" | "single";
type Setup = { size?: [number, number]; sidebar?: number; aside?: number; floating?: boolean };

async function start(page: Page, { size = [2560, 900], sidebar = 270, aside = 390, floating = false }: Setup = {}) {
  await page.setViewportSize({ width: size[0], height: size[1] });
  await page.addInitScript((a) => {
    if (sessionStorage.getItem("c12")) return;
    sessionStorage.setItem("c12", "1");
    localStorage.setItem("folio.workspace.sidebar", JSON.stringify({ width: a.sidebar, pinned: true, floating: a.floating }));
    localStorage.setItem("personal-word.asidePanelWidth", String(a.aside));
  }, { sidebar, aside, floating });
  const ids = await seedComments(page, ["attached"]);
  await page.evaluate(() => {
    const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
    const p = JSON.parse(localStorage.getItem(key)!);
    p.pageLayout = { mode: "pages", paper: "letter", margin: 96, zoom: 100 };
    localStorage.setItem(key, JSON.stringify(p));
  });
  await page.reload();
  await expect(page.locator(".format-bar").first()).toBeVisible();
  return ids;
}

const call = (page: Page, name: "setOn" | "select", value: unknown) =>
  page.evaluate(([n, v]) => (window as any).__commentView[n as string](v), [name, value] as const);

async function openResearch(page: Page) {
  await showTuckedSidebar(page);
  await page.locator(".sidebar .group-title[data-row-id=\"research\"]").click();
  // With Floating on and room for it, Research is the citation card.
  await expect(page.locator(".research-aside, .citation-card-float").first()).toBeVisible();
}

/** What stands where, once nothing has moved for four frames. Every box is in drawn px of the window. */
const measure = (page: Page) =>
  page.evaluate(async () => {
    const probe = document.body.appendChild(document.createElement("div"));
    probe.style.cssText = "position:absolute;visibility:hidden;width:100px;height:1px;zoom:0.5";
    const own = probe.getBoundingClientRect().width > 75;
    probe.remove();
    const box = (el: Element | null | undefined) => {
      if (!el || !(el as HTMLElement).offsetWidth) return null;
      let k = 1;
      if (own) for (let n: Element | null = el; n; n = n.parentElement) k *= parseFloat(getComputedStyle(n).zoom) || 1;
      const r = el.getBoundingClientRect();
      return { left: r.left * k, right: r.right * k, top: r.top * k, bottom: r.bottom * k, width: r.width * k };
    };
    const q = (s: string) => document.querySelector(s);
    const all = (s: string) => [...document.querySelectorAll(s)].map(box).filter((b) => b !== null);
    const read = () => ({
      row: q(".app")!.getBoundingClientRect().width,
      tucked: !!q(".sidebar-shell.is-overlay"),
      sidebar: q(".sidebar-shell.is-overlay") ? null : box(q("aside.sidebar")),
      paper: box(q(".editor-paper"))!,
      scroller: box(q(".writer-scroll"))!,
      aside: box(q(".research-aside")),
      cards: all(".comment-layer > article"),
      single: all(".comment-single-card:not([data-state=\"closing\"])"),
      column: (window as any).__commentView.get().cardsMode as string,
    });
    const frame = () => new Promise((done) => requestAnimationFrame(done));
    let last = "", same = 0;
    for (let i = 0; i < 120 && same < 4; i++) {
      await frame();
      const now = JSON.stringify(read());
      same = now === last && !document.getAnimations().some((a) => a.playState === "running") ? same + 1 : 0;
      last = now;
    }
    return JSON.parse(last) as ReturnType<typeof read>;
  });

type Cell = [mode: Mode, sidebar: "open" | "tucked", panel?: number, page?: number];
const WINDOWS = [2560, 1440, 1240, 1135, 850] as const;
const ALONE: Record<number, Cell[]> = {
  270: [["wide", "open"], ["slim", "open"], ["slim", "tucked"], ["single", "open"], ["single", "tucked"]],
  190: [["wide", "open"], ["wide", "open"], ["slim", "tucked"], ["single", "open"], ["single", "tucked"]],
};
const RESEARCH: Record<number, Cell[]> = {
  270: [["wide", "open", 390, 100], ["slim", "tucked", 301, 100], ["single", "tucked", 390, 100], ["single", "tucked", 390, 87], ["single", "tucked", 260, 68]],
  190: [["wide", "open", 260, 100], ["slim", "tucked", 260, 100], ["single", "open", 260, 92.5], ["single", "tucked", 260, 100], ["single", "tucked", 260, 68]],
};
const WIDTH = { wide: 280, slim: 240 };

/** One cell of the table, on a page that is at its width with comment view on. */
async function expectCell(page: Page, [mode, sidebar, panel, size]: Cell, width: number, attached: string) {
  let seen = await measure(page);
  expect(seen.row, "the row is the window").toBe(width);
  expect([seen.column, seen.tucked ? "tucked" : "open"]).toEqual([mode, sidebar]);
  if (panel !== undefined) {
    expect(Math.abs(seen.aside!.width - panel), `panel ${seen.aside!.width}`).toBeLessThanOrEqual(1);
    expect(Math.abs((seen.paper.width / 816) * 100 - size!), `page ${(seen.paper.width / 8.16).toFixed(2)}%`).toBeLessThanOrEqual(0.5);
  }
  const left = seen.sidebar?.right ?? 0;
  const right = seen.aside?.left ?? width;
  if (mode !== "single") {
    expect(seen.cards).toHaveLength(1);
    expect(Math.abs(seen.cards[0].width - WIDTH[mode]), `card ${seen.cards[0].width}`).toBeLessThanOrEqual(0.5);
    expect(seen.cards[0].left, "right of the page").toBeGreaterThanOrEqual(seen.paper.right - 0.5);
    expect(seen.cards[0].left, "clear of the sidebar").toBeGreaterThanOrEqual(left - 0.5);
    expect(seen.cards[0].right, "clear of the panel").toBeLessThanOrEqual(right + 0.5);
    return;
  }
  expect(seen.cards, "no column").toHaveLength(0);
  await call(page, "select", attached);
  await expect(page.locator(".comment-single-card .comment-card")).toBeVisible();
  seen = await measure(page);
  expect(seen.single).toHaveLength(1);
  expect(seen.single[0].left, "clear of the sidebar").toBeGreaterThanOrEqual(left - 0.5);
  expect(seen.single[0].right, "clear of the panel").toBeLessThanOrEqual(right + 0.5);
  // The single card takes no room: everything is as it is with the view off, and what was open still is.
  const still = ({ tucked, sidebar, paper, aside, scroller }: typeof seen) => ({ tucked, sidebar, aside, scroller, paper: [paper.left, paper.right] });
  await call(page, "setOn", false);
  await expect(page.locator(".comment-single-card")).toHaveCount(0);
  expect(still(await measure(page))).toEqual(still(seen));
  if (panel !== undefined) await expect(page.locator(".research-aside")).toBeVisible();
}

for (const sidebar of [270, 190])
  WINDOWS.forEach((width, i) => {
    test(`comments alone, ${width}, sidebar ${sidebar}`, async ({ page }) => {
      const ids = await start(page, { size: [width, 900], sidebar });
      await call(page, "setOn", true);
      await expectCell(page, ALONE[sidebar][i], width, ids.attached!);
    });
    for (const first of ["Research", "comment view"] as const)
      test(`comments with Research, ${width}, sidebar ${sidebar}, ${first} first`, async ({ page }) => {
        const aside = sidebar === 270 ? 390 : 260;
        const ids = await start(page, { size: [width, 900], sidebar, aside });
        if (first === "comment view") await call(page, "setOn", true);
        await openResearch(page);
        if (first === "Research") await call(page, "setOn", true);
        await page.mouse.move(width / 2, 895);
        await expectCell(page, RESEARCH[sidebar][i], width, ids.attached!);
      });
  });

test("Floating: the citation card never lies on a comment card, and shows exactly when both fit", async ({ page }) => {
  await start(page, { size: [1700, 900], floating: true });
  await openResearch(page);
  await call(page, "setOn", true);
  let shown = 0;
  for (let width = 1700; width <= 2560; width += 100) {
    await page.setViewportSize({ width, height: 900 });
    await page.mouse.move(width / 2, 895);
    const seen = await measure(page);
    const float = await page.locator(".citation-card-float").filter({ visible: true }).all();
    const comments = seen.cards;
    for (const el of float) {
      const f = (await el.boundingBox())!;
      for (const c of comments)
        expect(f.x >= c.right || f.x + f.width <= c.left || f.y >= c.bottom || f.y + f.height <= c.top, `${width}: the citation card lies on a comment card`).toBe(true);
    }
    // Right of the page, less the comment column: the citation card needs its least width and a gap on each side.
    const taken = (mode: string) => (mode === "wide" || mode === "slim" ? CARD_NEED[mode] : 0);
    let margin: number;
    if (float.length) margin = seen.scroller.right - seen.paper.right - taken(seen.column);
    else {
      // With the card the panel would take no room, so the page would stand as if it were alone beside the sidebar.
      const pane = width - (await page.locator(".sidebar-shell.is-floating").count() ? 0 : seen.sidebar?.width ?? 0);
      const column = taken(fitWorkspace({ rowWidth: pane, sidebarDocked: false, sidebarWidth: 270, panelWidth: null, panelMin: 260, panes: [{ share: 1, writing: true }], pageWidth: 816, zoom: 100, cards: CARD_NEED, sidebarFirst: true }).cards);
      margin = pane - pageLeft({ alone: pane, pane, page: 816, inset: 16, column: column || 16 }).centre - 408 - column;
    }
    expect(float.length, `${width}: ${margin} px free for the citation card`).toBe(margin >= 2 * FLOAT_GAP + CARD_MIN ? 1 : 0);
    shown += float.length;
  }
  expect(shown, "the card showed somewhere").toBeGreaterThan(0);
  expect(shown, "and was held back somewhere").toBeLessThan(9);
});

/** Whether the whole of the element is what one sees at its corners and middle. */
const whole = (page: Page, selector: string) =>
  page.locator(selector).evaluate((el) => {
    const r = el.getBoundingClientRect();
    const spots = [[r.left + 2, r.top + 2], [r.right - 2, r.top + 2], [r.left + 2, r.bottom - 2], [r.right - 2, r.bottom - 2], [(r.left + r.right) / 2, (r.top + r.bottom) / 2]];
    return spots.filter(([x, y]) => !el.contains(document.elementFromPoint(x, y))).length;
  });

test("Research dragged as wide as it goes over slim cards, then the window made small: nothing crosses, the card is whole", async ({ page }) => {
  const ids = await start(page, { size: [1500, 900] });
  await call(page, "setOn", true);
  await openResearch(page);
  expect((await measure(page)).column).toBe("slim");
  const edge = (await page.getByRole("separator", { name: "Resize side panel" }).boundingBox())!;
  const x = edge.x + edge.width / 2;
  await page.mouse.move(x, 500);
  await page.mouse.down();
  await page.mouse.move(x - 500, 500, { steps: 8 });
  let seen = await measure(page);
  expect(seen.column, "held").toBe("slim");
  expect(Math.round(seen.aside!.width)).toBe(720);
  const [card] = seen.cards;
  expect(seen.scroller.right, "the pane ends where the panel starts").toBeLessThanOrEqual(seen.aside!.left + 0.5);
  expect(card.left, "the card is right of the page").toBeGreaterThanOrEqual(seen.paper.right - 0.5);
  await page.locator(".writer-scroll").evaluate((el) => (el.scrollLeft = el.scrollWidth));
  seen = await measure(page);
  expect(seen.cards[0].right, "scrolled to the right, the whole card is in the pane").toBeLessThanOrEqual(seen.scroller.right + 0.5);
  expect(seen.cards[0].left).toBeGreaterThanOrEqual(seen.scroller.left - 0.5);
  expect(await whole(page, ".comment-layer > article >> nth=0"), "corners of the column card that something covers or cuts").toBe(0);
  // A window that changes size ends the drag (A7). One card at a time, then, inside the small pane.
  await page.setViewportSize({ width: 1000, height: 900 });
  await page.mouse.up();
  await page.locator(".writer-scroll").evaluate((el) => (el.scrollLeft = 0));
  seen = await measure(page);
  expect(seen.column).toBe("single");
  await call(page, "select", ids.attached);
  await expect(page.locator(".comment-single-card .comment-card")).toBeVisible();
  seen = await measure(page);
  expect(seen.single[0].left).toBeGreaterThanOrEqual(seen.scroller.left - 0.5);
  expect(seen.single[0].right).toBeLessThanOrEqual(seen.scroller.right + 0.5);
  expect(await whole(page, ".comment-single-card"), "corners of the card that something covers or cuts").toBe(0);
});

test("a notice does not stay on the card that is being written in", async ({ page }) => {
  await page.setViewportSize({ width: 1860, height: 900 }); // the notice is right of the page here, over the cards alone
  const rows = Array.from({ length: 60 }, (_, k) => ({ type: "paragraph", content: [{ type: "text", text: `Row ${k} here.` }] }));
  const [entryId] = await seedSections(page, { count: 2, blocks: () => rows });
  await putComments(page, [{ entryId, quote: "Row 0", text: "Short." }]);
  await call(page, "setOn", true);
  const text = page.locator(".writing-surface").first();
  const select = async (words: string) => {
    await text.focus();
    await editorCaughtUp(text);
    await text.evaluate((el: any, words) => {
      let from = -1;
      el.editor.state.doc.descendants((n: any, pos: number) => { if (from < 0 && n.isText && n.text.startsWith(words)) from = pos; });
      el.editor.commands.setTextSelection({ from, to: from + words.length });
    }, words);
    await editorCaughtUp(text);
  };
  await select("Row 24");
  await page.keyboard.press("Alt+Meta+m");
  const box = page.getByRole("textbox", { name: "Comment", exact: true });
  await expect(box).toBeFocused();
  await page.keyboard.type("Half.");
  const card = page.locator(".comment-layer > article").filter({ has: box });
  await card.evaluate((el) => (el.closest(".writer-scroll")!.scrollTop += el.getBoundingClientRect().bottom - el.closest(".writer-scroll")!.getBoundingClientRect().bottom));
  await select("Row 5"); // a second comment is refused: the draft's card takes the keyboard, and the notice says why
  await page.keyboard.press("Alt+Meta+m");
  await expect(box).toBeFocused();
  const notice = (await page.locator(".notice").boundingBox())!;
  await expect.poll(async () => { const c = (await card.boundingBox())!; return c.x < notice.x + notice.width && c.x + c.width > notice.x ? notice.y - c.y - c.height : NaN; }, { message: "the notice is under the card, which it would cover" }).toBeGreaterThanOrEqual(0);
});
