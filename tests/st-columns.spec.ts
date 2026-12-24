import { expect, test, type Locator, type Page } from "@playwright/test";
import { GROUPS } from "../src/settings/layout";
import { create } from "./pages-helpers";
import { openSettings } from "./helpers/settings";

// J2: Settings shows its groups in two balanced columns when the page is at least 992 px wide, else in one
// (components/layout.css). The names stay pinned at the top of the panel while their group scrolls.

const SHOTS = process.env.ST_COLUMNS_SHOTS;
const WIDE = { width: 2560, height: 1440 };

const panelOf = (dialog: Locator) => dialog.getByRole("tabpanel");

type Group = { name: string; col: number; top: number; bottom: number; height: number; pieces: number; strays: string[] };
type Layout = { width: number; space: number; columns: number; groups: Group[] };

/** The groups as drawn. `top` and `bottom` are in the panel's content, so scrolling does not change them. */
const layout = (dialog: Locator): Promise<Layout> => panelOf(dialog).evaluate((panel) => {
  const host = panel.querySelector<HTMLElement>(".columns-host")!;
  const probe = panel.appendChild(document.createElement("div"));
  probe.style.width = "var(--space-6)";
  const space = probe.getBoundingClientRect().width;
  probe.remove();
  const sections = [...host.querySelectorAll<HTMLElement>(":scope > .columns-2 > *")];
  const lefts = [...new Set(sections.map((s) => Math.round(s.getBoundingClientRect().left)))].sort((a, b) => a - b);
  const groups = sections.map((section) => {
    const box = section.getBoundingClientRect();
    const content = section.lastElementChild!.getBoundingClientRect();
    // Anything of the group that stands outside its own column.
    const strays = [...section.querySelectorAll<HTMLElement>("*")]
      .filter((el) => { const r = el.getBoundingClientRect(); return r.width > 1 && (r.left < box.left - 4.5 || r.right > box.right + 4.5); })
      .map((el) => `${el.tagName.toLowerCase()}.${el.className}`);
    return {
      name: section.querySelector(".fold-title")?.textContent ?? "",
      col: lefts.indexOf(Math.round(box.left)),
      top: box.top + panel.scrollTop, bottom: content.bottom + panel.scrollTop, height: box.height,
      pieces: section.getClientRects().length, strays,
    };
  });
  return { width: host.getBoundingClientRect().width, space, columns: lefts.length, groups };
});

/** Every rule of the columns that holds whatever the width. */
function expectColumns(m: Layout, columns: number, where: string) {
  expect(m.columns, `${where}: columns`).toBe(columns);
  for (const g of m.groups) {
    expect(g.pieces, `${where} ${g.name}: not split`).toBe(1);
    expect.soft(g.strays, `${where} ${g.name}: inside its column`).toEqual([]);
  }
  for (let col = 0; col < columns; col++) {
    const mine = m.groups.filter((g) => g.col === col);
    for (let i = 1; i < mine.length; i++) {
      expect(Math.abs(mine[i]!.top - mine[i - 1]!.bottom - m.space), `${where}: space above ${mine[i]!.name}`).toBeLessThanOrEqual(0.5);
    }
  }
  if (columns !== 2) return;
  // The split that keeps the order and gives the lowest taller column.
  const heights = m.groups.map((g) => g.height);
  const sum = (from: number, to: number) => heights.slice(from, to).reduce((a, b) => a + b, 0);
  const least = Math.min(...heights.map((_, i) => Math.max(sum(0, i + 1), sum(i + 1, heights.length))));
  expect(Math.max(...[0, 1].map((col) => m.groups.filter((g) => g.col === col).reduce((a, g) => a + g.height, 0))), `${where}: the best split`).toBeLessThanOrEqual(least + 0.5);
  const firsts = [0, 1].map((col) => m.groups.find((g) => g.col === col)!.top);
  expect(Math.abs(firsts[0]! - firsts[1]!), `${where}: first names on one line`).toBeLessThanOrEqual(0.5);
  const bottoms = [0, 1].map((col) => Math.max(...m.groups.filter((g) => g.col === col).map((g) => g.bottom)));
  expect(Math.abs(bottoms[0]! - bottoms[1]!), `${where}: balanced`).toBeLessThanOrEqual(Math.max(...m.groups.map((g) => g.height)));
  // The order on the page runs down the first column, then down the second.
  const read = [...m.groups].sort((a, b) => a.col - b.col || a.top - b.top).map((g) => g.name);
  expect(read, `${where}: reading order`).toEqual(m.groups.map((g) => g.name));
}

async function open(page: Page, title: string, tab: string, size = WIDE) {
  await page.setViewportSize(size);
  await create(page, title);
  return openSettings(page, tab);
}

const settle = (page: Page) => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r)))));

test("one column at 991 px of Settings page, two at 992, also with a group folded", async ({ page }) => {
  const dialog = await open(page, "Room", "Appearance");
  for (const tab of ["General", "Appearance", "Writing", "Storage"]) {
    await dialog.getByRole("tab", { name: tab, exact: true }).click();
    for (const folded of [false, true]) {
      if (folded) await panelOf(dialog).locator(".fold-row").first().click();
      for (const [width, columns] of [[991, 1], [992, 2]] as const) {
        const style = await page.addStyleTag({ content: `.columns-host { width: ${width}px !important; }` });
        await settle(page); // the height the columns wrap at is set by script, before the next frame is painted
        const m = await layout(dialog);
        expect(m.width).toBe(width);
        expectColumns(m, columns, `${tab} ${width}${folded ? " folded" : ""}`);
        if (columns === 2 && (tab === "Appearance" || tab === "Writing")) {
          // Groups of unequal height: the two columns end closer together than the tallest group is high.
          expect(new Set(m.groups.map((g) => Math.round(g.height))).size).toBeGreaterThan(2);
          const ends = [0, 1].map((col) => Math.max(...m.groups.filter((g) => g.col === col).map((g) => g.bottom)));
          expect(Math.abs(ends[0]! - ends[1]!)).toBeLessThan(Math.max(...m.groups.map((g) => g.height)));
        }
        await style.evaluate((el) => (el as Element).remove());
      }
    }
    await panelOf(dialog).locator(".fold-row").first().click();
  }
});

test("the columns follow a change of text size and of window width while Settings is open", async ({ page }) => {
  const dialog = await open(page, "Live", "Appearance");
  const check = async (columns: number, where: string) => {
    await settle(page);
    expectColumns(await layout(dialog), columns, where);
  };
  for (const size of ["Largest", "Smaller", "Default"]) {
    await dialog.getByRole("tab", { name: "Appearance", exact: true }).click();
    await dialog.getByRole("button", { name: "Interface text size", exact: true }).click();
    await page.getByRole("option", { name: size, exact: true }).click();
    for (const tab of ["Appearance", "General", "Writing", "Storage"]) {
      await dialog.getByRole("tab", { name: tab, exact: true }).click();
      await check(2, `${size} ${tab}`);
    }
  }
  // About the narrowest window with two columns: the rows are taller there, and no group comes or goes.
  await dialog.getByRole("tab", { name: "Appearance", exact: true }).click();
  for (const [width, height, columns] of [[2330, 1440, 2], [850, 600, 1], [2330, 1440, 2], [2560, 1440, 2]] as const) {
    await page.setViewportSize({ width, height });
    await check(columns, `resized to ${width}`);
  }
});

for (const [width, height] of [[2560, 1440], [1920, 1080], [1512, 982], [1440, 900], [850, 600]] as const) {
  test(`at ${width} x ${height} there are two columns exactly when the page has the room`, async ({ page }) => {
    const dialog = await open(page, "Sizes", "Appearance", { width, height });
    let top: number | null = null;
    for (const tab of ["General", "Appearance", "Writing", "Goals", "Storage", "Shortcuts"]) {
      await dialog.getByRole("tab", { name: tab, exact: true }).click();
      const now = (await dialog.boundingBox())!.y;
      top ??= now;
      expect(now, `${tab}: the window's top edge stays put`).toBe(top);
      if (tab === "Shortcuts") {
        await expect(panelOf(dialog).locator(".columns-host")).toHaveCount(0);
        continue;
      }
      const m = await layout(dialog);
      expect(m.width >= 992, `${tab}: room at ${width}`).toBe(width === 2560);
      // A tab with one group has nothing for a second column.
      expectColumns(m, m.width >= 992 && m.groups.length > 1 ? 2 : 1, `${tab} at ${width}`);
      // Nothing in a row runs out of it, and every dropdown, mark and Reset is whole.
      const spill = await panelOf(dialog).evaluate((panel) =>
        [...panel.querySelectorAll<HTMLElement>(".settings-field, .settings-row")].filter((row) => row.scrollWidth > row.clientWidth + 1).map((row) => row.textContent));
      expect.soft(spill, `${tab} rows`).toEqual([]);
    }
  });
}

test("Tab walks the groups in the page's order, down the first column and then down the second", async ({ page }) => {
  const dialog = await open(page, "Order", "Appearance");
  for (const tab of ["Appearance", "Writing"] as const) {
    await dialog.getByRole("tab", { name: tab, exact: true }).click();
    const present = (await layout(dialog)).groups.map((g) => g.name).filter(Boolean);
    // The order of layout.ts.
    const named = GROUPS[tab.toLowerCase() as "appearance" | "writing"];
    const wanted = named.filter((name) => present.includes(name));
    expect(wanted.length).toBeGreaterThan(3);
    await panelOf(dialog).locator(".fold-row").first().focus();
    const seen: string[] = [];
    for (let i = 0; i < 90; i++) {
      const name = await page.evaluate(() => {
        const section = document.activeElement?.closest(".columns-2 > *");
        return section ? section.querySelector(".fold-title")?.textContent ?? "" : null;
      });
      if (name === null) break;
      if (name && seen.at(-1) !== name) seen.push(name);
      // WebKit's plain Tab skips buttons, as Safari does.
      await page.keyboard.press(process.env.PW_BROWSER === "webkit" ? "Alt+Tab" : "Tab");
    }
    expect(seen.filter((name) => wanted.includes(name)), tab).toEqual(wanted);
  }
});

test("folding by key keeps the focus on the name, and the name in view", async ({ page }) => {
  const dialog = await open(page, "Fold place", "Writing", { width: WIDE.width, height: 600 }); // low: Writing is short
  const panel = panelOf(dialog);
  const top = (await dialog.boundingBox())!.y;
  const groups = (await layout(dialog)).groups.filter((g) => g.name);
  // The second group of each column: it has room above it, so the panel can be scrolled.
  // (J10 made "Toolbar and strip" two rows high, so a column may hold one group only.)
  const second = [0, 1].flatMap((col) => groups.filter((g) => g.col === col)[1]?.name ?? []);
  expect(second.length).toBeGreaterThan(0);
  for (const name of second) {
    const fold = panel.getByRole("heading", { level: 2, name, exact: true }).getByRole("button");
    // Its name a little under the panel's top, so the panel is scrolled but the name is not stuck.
    await fold.evaluate((el) => {
      const scroller = el.closest<HTMLElement>(".tabs-panel")!;
      scroller.scrollTop = 0; // from the top: a name already stuck would measure where it is stuck
      scroller.scrollTop += el.getBoundingClientRect().top - scroller.getBoundingClientRect().top - 60;
    });
    await fold.focus();
    const before = await panel.evaluate((el) => el.scrollTop);
    expect(before, `${name}: the panel is scrolled`).toBeGreaterThan(0);
    for (const open of ["false", "true"]) {
      await page.keyboard.press("Enter");
      await expect(fold).toHaveAttribute("aria-expanded", open);
      await settle(page);
      await expect(fold).toBeFocused();
      const [at, box] = [(await fold.locator(".fold-title").boundingBox())!, (await panel.boundingBox())!];
      expect(at.y, `${name} ${open}: under the panel's top`).toBeGreaterThanOrEqual(box.y - 0.5);
      expect(at.y + at.height, `${name} ${open}: above its foot`).toBeLessThanOrEqual(box.y + box.height + 0.5);
      expect((await dialog.boundingBox())!.y).toBe(top);
      expectColumns(await layout(dialog), 2, `${name} ${open}`);
    }
  }
});

/** Wholly inside the panel, top to bottom. */
const inView = (el: Locator) => el.evaluate((node) => {
  const [at, box] = [node.getBoundingClientRect(), node.closest(".tabs-panel")!.getBoundingClientRect()];
  return at.top >= box.top - 0.5 && at.bottom <= box.bottom + 0.5;
});

test("a name in view stays where it is when it is pressed, also just under the panel's top", async ({ page }) => {
  // One column: no group moves before the one that is folded.
  const dialog = await open(page, "Press", "Writing", { width: 1440, height: 900 });
  const fold = panelOf(dialog).locator(".fold-row").nth(1);
  await fold.evaluate((el) => {
    const scroller = el.closest<HTMLElement>(".tabs-panel")!;
    scroller.scrollTop += el.getBoundingClientRect().top - scroller.getBoundingClientRect().top - 12;
  });
  const before = (await fold.boundingBox())!.y;
  for (const open of ["false", "true"]) {
    await fold.evaluate((el: HTMLElement) => el.click()); // not Playwright's click, which scrolls by itself
    await expect(fold).toHaveAttribute("aria-expanded", open);
    await settle(page);
    expect(Math.abs((await fold.boundingBox())!.y - before), open).toBeLessThanOrEqual(1);
  }
});

test("in two columns a link in the search results, and a row used there, are in view once the search is left", async ({ page }) => {
  const dialog = await open(page, "Land", "General");
  const search = dialog.getByRole("searchbox", { name: "Search settings" });
  for (const [tab, link, name] of [["Appearance", "Sidebar rows", "Sidebar"], ["Appearance", "Interface font", "Font and size"]] as const) {
    await dialog.getByRole("tab", { name: "General", exact: true }).click();
    await search.fill(link);
    await dialog.getByRole("region", { name: "Search results" }).getByRole("button", { name: link, exact: true }).click();
    await expect(dialog.getByRole("tab", { name: tab, exact: true })).toHaveAttribute("aria-selected", "true");
    await settle(page);
    expect(await inView(panelOf(dialog).getByRole("heading", { level: 2, name, exact: true })), name).toBe(true);
  }
  // The row's group folded first, too: leaving the search opens it.
  for (const folded of [false, true]) {
    await dialog.getByRole("tab", { name: "Writing", exact: true }).click();
    if (folded) await panelOf(dialog).getByRole("heading", { level: 2, name: "Focus mode", exact: true }).getByRole("button").click();
    await dialog.getByRole("tab", { name: "General", exact: true }).click();
    await search.fill("Keep bright");
    await dialog.getByRole("region", { name: "Search results" }).locator('[data-setting="focus.unit"] .dropdown-button').click();
    await page.keyboard.press("Escape"); // the menu
    await search.press("Escape"); // the search
    await settle(page);
    const row = panelOf(dialog).locator('[data-setting="focus.unit"]');
    await expect(row.locator(".dropdown-button")).toBeFocused();
    expect(await inView(row), `the row, its group ${folded ? "folded" : "open"}`).toBe(true);
  }
});

test("in the narrowest two columns, at the largest text size, every word stays in its column, a long folder path too", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("folio.workspace.settings", JSON.stringify({ "text.scale": 1.2, "backup.folder": "/Users/someone/Library/CloudStorage/Dropbox/Writing-Software-Backups" })));
  const dialog = await open(page, "Words", "General", { width: 2330, height: 1440 });
  for (const tab of ["General", "Appearance", "Writing", "Goals", "Storage"]) {
    await dialog.getByRole("tab", { name: tab, exact: true }).click();
    await settle(page);
    expect((await layout(dialog)).columns, tab).toBe(tab === "Goals" ? 1 : 2);
    const out = await panelOf(dialog).evaluate((panel) => [...panel.querySelectorAll<HTMLElement>(".columns-2 > *")].flatMap((group) => {
      const words = document.createTreeWalker(group, NodeFilter.SHOW_TEXT);
      const right = group.getBoundingClientRect().right;
      const past: string[] = [];
      while (words.nextNode()) {
        const range = document.createRange();
        range.selectNodeContents(words.currentNode);
        if (range.getBoundingClientRect().right > right + 1) past.push(words.currentNode.textContent!);
      }
      return past;
    }));
    expect.soft(out, tab).toEqual([]);
  }
});

test("a dropdown in either column opens whole or scrolls, inside the window", async ({ page }) => {
  const dialog = await open(page, "Menus", "Appearance");
  // Writing has dropdowns in one column only, so it is not one of the two.
  for (const tab of ["Appearance"]) {
    await dialog.getByRole("tab", { name: tab, exact: true }).click();
    const buttons = panelOf(dialog).locator(".columns-2 .settings-field .dropdown-button");
    const at = await buttons.evaluateAll((all) => all.map((el) => [el.closest(".columns-2 > *")!.getBoundingClientRect().left, el.getBoundingClientRect().top]));
    const lefts = [...new Set(at.map(([left]) => Math.round(left!)))].sort((a, b) => a - b);
    expect(lefts.length, `${tab}: dropdowns in two columns`).toBe(2);
    for (const left of lefts) {
      // The lowest and the highest dropdown of the column.
      const mine = at.map(([x, y], i) => ({ i, x: Math.round(x!), y: y! })).filter((b) => b.x === left).sort((a, b) => a.y - b.y);
      for (const { i } of [mine[0]!, mine.at(-1)!]) {
        await buttons.nth(i).scrollIntoViewIfNeeded();
        await buttons.nth(i).click();
        const menu = page.locator(".dropdown-menu");
        await expect(menu).toBeVisible();
        await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== "running"));
        const m = await menu.evaluate((el) => {
          const box = el.getBoundingClientRect();
          const window_ = el.closest(".dialog")!.getBoundingClientRect();
          const options = [...el.querySelectorAll<HTMLElement>(".dropdown-option")];
          const inSight = options.filter((o) => {
            const r = o.getBoundingClientRect();
            const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
            return !!hit && o.contains(hit);
          }).length;
          return { pieces: el.getClientRects().length, inside: box.left >= window_.left && box.right <= window_.right && box.top >= window_.top && box.bottom <= window_.bottom, options: options.length, inSight };
        });
        expect(m.pieces, `${tab} menu ${i}: in one piece`).toBe(1);
        expect(m.inside, `${tab} menu ${i}: inside the window`).toBe(true);
        expect(m.inSight, `${tab} menu ${i}: ${JSON.stringify(m)}`).toBeGreaterThanOrEqual(Math.min(m.options, 6));
        await page.keyboard.press("Escape");
        await expect(menu).toHaveCount(0);
      }
    }
  }
});

test("at 2560 the slider row stays one line: its hidden Reset does not drop to a line of its own", async ({ page }) => {
  const dialog = await open(page, "Slider", "Writing");
  await settle(page);
  expect((await dialog.locator('[data-setting="focus.dim"]').boundingBox())!.height).toBeLessThanOrEqual(33);
});

test("in two columns every dropdown row is one line, whole, with its mark and Reset beside it, also with a Custom colour", async ({ page }) => {
  const dialog = await open(page, "Marks", "Appearance");
  await dialog.getByRole("button", { name: "Accent colour", exact: true }).click();
  await page.getByRole("option", { name: "Custom", exact: true }).click();
  // 2560: the owner's size. 2400: a column has less than the 536 px a 300 px dropdown and Reset need.
  for (const width of [2560, 2400]) {
    await page.setViewportSize({ width, height: 1440 });
    for (const tab of ["General", "Appearance", "Writing", "Goals", "Storage"]) {
      await dialog.getByRole("tab", { name: tab, exact: true }).click();
      await settle(page);
      const rows = await panelOf(dialog).locator(".columns-2 .settings-field:has(.dropdown):has(.settings-reset)").evaluateAll((all) => all.map((row) => {
        const parts = [...row.querySelectorAll(".dropdown-button, .context-menu-swatch, .settings-reach, .settings-reset")].map((el) => el.getBoundingClientRect());
        return {
          name: row.textContent, height: Math.round(row.getBoundingClientRect().height),
          apart: parts.every((r, i) => !i || r.left >= parts[i - 1]!.right), whole: parts.at(-1)!.right <= row.getBoundingClientRect().right + 0.5,
        };
      }));
      expect(rows.length).toBeGreaterThan(0);
      for (const row of rows) expect(row, `${tab} at ${width}`).toEqual({ name: row.name, height: 32, apart: true, whole: true });
    }
  }
});

/** For each column, the group whose section has been scrolled past its top: its name must stand on the panel's top. */
async function expectPinned(page: Page, dialog: Locator, columns: number, where: string) {
  await settle(page);
  const m = await panelOf(dialog).evaluate((panel) => {
    const p = panel.getBoundingClientRect();
    const names = [...panel.querySelectorAll<HTMLElement>(".columns-2 > .settings-section h2")].flatMap((h2) => {
      const section = h2.closest(".settings-section")!.getBoundingClientRect();
      const h = h2.getBoundingClientRect();
      // Passed its top, and enough of the group still below for the name to stand in.
      if (!(section.top < p.top - 1 && section.bottom > p.top + 2 * h.height + 32)) return [];
      const hit = document.elementFromPoint(h.left + 4, h.top + h.height / 2);
      return [{ name: h2.textContent, left: Math.round(section.left), off: h.top - p.top, seen: !!hit && h2.contains(hit), position: getComputedStyle(h2).position }];
    });
    const s = getComputedStyle(panel) as CSSStyleDeclaration & { webkitMaskImage?: string };
    return { names, mask: s.maskImage || s.webkitMaskImage || "none" };
  });
  expect(new Set(m.names.map((n) => n.left)).size, `${where}: a name to pin in each column ${JSON.stringify(m.names)}`).toBe(columns);
  for (const n of m.names) {
    expect(n.position, `${where} ${n.name}`).toBe("sticky");
    expect(Math.abs(n.off), `${where} ${n.name}: on the panel's top`).toBeLessThanOrEqual(1);
    expect(n.seen, `${where} ${n.name}: not covered`).toBe(true);
  }
  // Not faded: there is no mask, or it starts opaque at the top.
  expect(m.mask, `${where}: ${m.mask}`).toMatch(/^(none|linear-gradient\(rgb\()/);
}

// 700 px high: the panel scrolls far enough to pin a group of each column in mid-scroll.
for (const [columns, size] of [[1, { width: 1440, height: 700 }], [2, { width: WIDE.width, height: 700 }]] as const) {
  test(`the names stay pinned, ${columns === 1 ? "one column" : "two columns"}`, async ({ page }) => {
    const dialog = await open(page, "Pinned", "Writing", size);
    const panel = panelOf(dialog);
    const m = await layout(dialog);
    expect(m.columns).toBe(columns);
    for (let col = 0; col < columns; col++) {
      // A group in the middle of its column, with its name just passed.
      const mine = m.groups.filter((g) => g.col === col && g.name && g.height > 200);
      const group = mine[Math.floor(mine.length / 2)]!;
      await panel.evaluate((el, top) => { el.scrollTop = top - el.getBoundingClientRect().top + 40; }, group.top);
      await settle(page);
      const off = await panel.getByRole("heading", { level: 2, name: group.name, exact: true }).evaluate((h) => h.getBoundingClientRect().top - h.closest(".tabs-panel")!.getBoundingClientRect().top);
      expect(Math.abs(off), `${group.name} pinned mid-scroll`).toBeLessThanOrEqual(1);
      expect(await panel.evaluate((el) => getComputedStyle(el).maskImage || "none"), "mid-scroll: not faded at the top").toMatch(/^(none|linear-gradient\(rgb\()/);
    }
    // Two columns' end is looked at on Appearance: since J7 Writing's first column ends too high to leave a name there
    // at any window height.
    if (columns === 2) {
      await dialog.getByRole("tab", { name: "Appearance", exact: true }).click();
      await settle(page);
    }
    await panel.evaluate((el) => { el.scrollTop = el.scrollHeight; });
    await expectPinned(page, dialog, columns, "at the end");
  });
}

/** Painted, not only placed: the screen differs when the thing is hidden. WebKit places a sticky or scaled box in the
 *  second column of a CSS multi-column box and never draws it, so measuring boxes cannot tell. */
async function painted(page: Page, target: Locator) {
  // A handle: a locator by role no longer finds what is hidden.
  const el = (await target.elementHandle())!;
  const clip = (await el.boundingBox())!;
  const drawn = await page.screenshot({ clip });
  await el.evaluate((node: HTMLElement) => { node.style.visibility = "hidden"; });
  const bare = await page.screenshot({ clip });
  await el.evaluate((node: HTMLElement) => { node.style.visibility = ""; });
  return !drawn.equals(bare);
}

test("every group's name is painted, in both columns, at the top, scrolled to the middle and at the end", async ({ page }) => {
  const dialog = await open(page, "Paint", "General");
  const panel = panelOf(dialog);
  const titles = panel.locator(".settings-section h2 .fold-title");
  for (const tab of ["General", "Appearance", "Writing", "Goals", "Storage"]) {
    await dialog.getByRole("tab", { name: tab, exact: true }).click();
    await page.mouse.move(0, 0);
    for (const at of [0, 0.5, 1]) {
      await panel.evaluate((el, at) => { el.scrollTop = (el.scrollHeight - el.clientHeight) * at; }, at);
      await settle(page);
      // The names wholly inside the panel, and which half of it each stands in.
      const names = await panel.evaluate((el) => {
        const box = el.getBoundingClientRect();
        return [...el.querySelectorAll(".settings-section h2 .fold-title")].flatMap((title, i) => {
          const r = title.getBoundingClientRect();
          return r.top >= box.top - 0.5 && r.bottom <= box.bottom + 0.5 ? [{ i, name: title.textContent, right: r.left > box.left + box.width / 2 }] : [];
        });
      });
      if (at < 1) expect(new Set(names.map((n) => n.right)).size, `${tab} at ${at}: a name to look at in each column`).toBe(tab === "Goals" ? 1 : 2);
      for (const n of names) expect.soft(await painted(page, titles.nth(n.i)), `${tab} at ${at}: ${n.name} painted`).toBe(true);
    }
  }
});

test("a button in the right column is painted while it is held down", async ({ page }) => {
  const dialog = await open(page, "Held", "General");
  const button = dialog.getByRole("button", { name: "Check for updates" });
  const [at, window] = [(await button.boundingBox())!, (await dialog.boundingBox())!];
  expect(at.x, "in the right column").toBeGreaterThan(window.x + window.width / 2);
  await page.mouse.move(at.x + at.width / 2, at.y + at.height / 2);
  await page.mouse.down();
  await expect.poll(() => button.evaluate((el) => getComputedStyle(el).transform), { message: "pressed" }).not.toBe("none");
  expect(await painted(page, button), "painted while pressed").toBe(true);
  // Let go away from it, so nothing is clicked.
  await page.mouse.move(0, 0);
  await page.mouse.up();
});

// Pictures to look at, not a check: the window on every tab, at the top and, where it scrolls, mid-scroll and at the end.
for (const [width, height] of [[2560, 1440], [2400, 1440], [1440, 900], [1512, 982], [850, 600]] as const) {
  for (const scheme of ["light", "dark"] as const) {
    test(`J2 shots at ${width} x ${height}, ${scheme}`, async ({ page }, testInfo) => {
      test.skip(!SHOTS, "set ST_COLUMNS_SHOTS=1 to save pictures");
      await page.emulateMedia({ colorScheme: scheme });
      const dialog = await open(page, "Pictures", "General", { width, height });
      const panel = panelOf(dialog);
      for (const tab of ["General", "Appearance", "Writing", "Shortcuts", "Goals", "Storage"]) {
        await dialog.getByRole("tab", { name: tab, exact: true }).click();
        await page.mouse.move(0, 0);
        const scrolls = await panel.evaluate((el) => el.scrollHeight > el.clientHeight + 1);
        for (const [place, at] of [["top", 0], ["mid", 0.5], ["end", 1]] as const) {
          if (at > 0 && !scrolls) continue;
          await panel.evaluate((el, at) => { el.scrollTop = (el.scrollHeight - el.clientHeight) * at; }, at);
          await settle(page);
          await dialog.screenshot({ path: testInfo.outputPath(`${tab}-${place}.png`) });
        }
      }
    });
  }
}
