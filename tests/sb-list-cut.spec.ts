import { expect, test, type Page } from "@playwright/test";
import { create } from "./pages-helpers";

// SB-4 (0.7.0, ledger SB-h, investigate): when the sidebar's group list is taller than its room, the list is cut above
// the bottom rows (Read, Comments, ...). Is the fade drawn at the cut, is a row half hidden there, and is the cut kept
// across a tuck and bring-back? Every measure is logged for the notes.

/** Five sections (one empty), three fragments and six sources: a list taller than the window (SB-3's fixture). Reloads. */
async function seed(page: Page) {
  await page.evaluate(() => {
    const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
    const project = JSON.parse(localStorage.getItem(key)!);
    const base = project.entries.find((e: { kind: string }) => e.kind === "section");
    const entry = (id: string, kind: string, title: string, text: string) => ({
      ...base,
      id,
      kind,
      title,
      origin: null,
      content: { type: "doc", content: text ? [{ type: "paragraph", content: [{ type: "text", text }] }] : [{ type: "paragraph" }] },
      text,
    });
    const sections = ["Opening", "Second", "Third", "Fourth", "Empty"].map((title, i) =>
      entry(i === 0 ? base.id : crypto.randomUUID(), "section", title, title === "Empty" ? "" : `${title} words.`),
    );
    const fragments = ["Kept one", "Kept two", "Kept three"].map((title) => entry(crypto.randomUUID(), "fragment", title, `${title} text.`));
    project.entries = [...sections, ...fragments];
    project.order = sections.map((s: { id: string }) => s.id);
    project.research = {
      ...(project.research ?? {}),
      sources: ["Coastal Methods", "Kelp Forests", "Tide Tables", "Harbour Ledgers", "River Mouths", "Salt Marshes"].map((title, i) => ({
        id: `src-${i}`,
        kind: "book",
        title,
        authors: [`Author ${i}`],
        publisher: "Harbor Press",
        year: String(2010 + i),
      })),
      notes: project.research?.notes ?? [],
      footnotes: project.research?.footnotes ?? [],
    };
    localStorage.setItem(key, JSON.stringify(project));
    localStorage.setItem("personal-word.restoreTabs", "true");
    localStorage.setItem("folio.lastProject", project.id);
    localStorage.setItem("personal-word.prose-check", "false");
  });
  await page.reload();
  await expect(page.getByRole("textbox", { name: "Writing editor", exact: true })).toBeVisible();
}

const frames = (page: Page) => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));

type Cut = {
  scrollHeight: number;
  clientHeight: number;
  scrollTop: number;
  fadeAttr: boolean;
  mask: string;
  cutRow: { id: string; text: string; heading: boolean; shown: number; height: number } | null;
  lastWhole: { id: string; heading: boolean } | null;
  gapToBottomRows: number;
};

/** (a) to (e) of the card: the list's sizes, the fade, the row crossing the cut, the gap to the bottom rows. */
async function measure(page: Page, label: string): Promise<Cut> {
  await frames(page);
  const cut = await page.evaluate(() => {
    const groups = document.querySelector<HTMLElement>(".sidebar-groups")!;
    const g = groups.getBoundingClientRect();
    const bottomRows = document.querySelector<HTMLElement>(".sidebar-bottom-groups")!.getBoundingClientRect();
    const cs = getComputedStyle(groups);
    // Rows and headings only (the rail's marks also carry data-row-id, but sit beside the list).
    const rows = [...groups.querySelectorAll<HTMLElement>("button.entry-main[data-row-id], .group-title[data-row-id]")].filter(
      (el) => el.getBoundingClientRect().height > 0,
    );
    const crossing = rows.find((el) => {
      const r = el.getBoundingClientRect();
      return r.top < g.bottom - 0.5 && r.bottom > g.bottom + 0.5;
    });
    const whole = rows.filter((el) => {
      const r = el.getBoundingClientRect();
      return r.top >= g.top - 0.5 && r.bottom <= g.bottom + 0.5;
    });
    const last = whole[whole.length - 1];
    const describe = (el: HTMLElement) => ({ id: el.dataset.rowId!, heading: el.classList.contains("group-title") });
    return {
      scrollHeight: groups.scrollHeight,
      clientHeight: groups.clientHeight,
      scrollTop: groups.scrollTop,
      fadeAttr: groups.hasAttribute("data-scroll-bottom"),
      mask: cs.maskImage || cs.getPropertyValue("-webkit-mask-image") || "none",
      cutRow: crossing
        ? {
            ...describe(crossing),
            text: (crossing.textContent ?? "").trim().slice(0, 30),
            shown: Math.round((g.bottom - crossing.getBoundingClientRect().top) * 10) / 10,
            height: Math.round(crossing.getBoundingClientRect().height * 10) / 10,
          }
        : null,
      lastWhole: last ? describe(last) : null,
      gapToBottomRows: Math.round((bottomRows.top - g.bottom) * 10) / 10,
    };
  });
  console.log(`SB-4 ${label}: ${JSON.stringify(cut)}`);
  return cut;
}

/** Shows a tucked sidebar with its edge button and waits for the slide in; the pointer then rests inside it. */
async function showIfTucked(page: Page) {
  if (!(await page.locator(".sidebar-shell.is-overlay").count())) return;
  const edge = (await page.locator('button[aria-label="Show sidebar"]').boundingBox())!;
  await page.mouse.click(edge.x + edge.width / 2, edge.y + edge.height / 2);
  const shown = page.locator(".sidebar-shell.is-revealed .sidebar");
  await expect(shown).toBeVisible();
  await expect.poll(async () => (await shown.boundingBox())?.x).toBe(0);
  await page.mouse.move(8, 48);
}

// 850 x 600 joins the card's 862 x 682 (master Decision 8).
for (const size of [{ width: 1240, height: 840 }, { width: 862, height: 682 }, { width: 850, height: 600 }]) {
  test(`${size.width} x ${size.height}: the cut list has its fade drawn and a row half hidden at the cut`, async ({ page }, testInfo) => {
    await page.setViewportSize(size);
    await create(page, `List cut ${size.width}`);
    await seed(page);
    await showIfTucked(page);
    if (size.width === 1240) await expect(page.locator(".sidebar-shell")).toHaveClass(/is-pinned/);
    else await page.mouse.move(8, 48);
    // At 850 x 600, unscrolled, the cut falls between two rows: a small scroll puts a row across it.
    if (size.width === 850) await page.locator(".sidebar-groups").evaluate((el) => { el.scrollTop = 20; });
    const cut = await measure(page, `${size.width}x${size.height} at rest`);
    expect(cut.scrollHeight, "(a) the list is taller than its room").toBeGreaterThan(cut.clientHeight);
    expect(cut.fadeAttr, "(b) data-scroll-bottom is set").toBe(true);
    expect(cut.mask, "(b) the mask is drawn").not.toBe("none");
    expect(cut.cutRow, "(c) a row (or heading) crosses the cut").not.toBeNull();
    expect(cut.cutRow!.shown, "(c) it is partly shown").toBeGreaterThan(0);
    expect(cut.cutRow!.shown, "(c) and partly hidden").toBeLessThan(cut.cutRow!.height);
    expect(cut.gapToBottomRows, "(d) the list meets the bottom rows").toBeGreaterThanOrEqual(-0.5);
    expect(cut.gapToBottomRows, "(d) with no gap").toBeLessThanOrEqual(1);
    // (e) is recorded, not asserted: whether the last whole thing is a heading with none of its rows.
    console.log(`SB-4 (e) ${size.width}x${size.height}: last whole item ${JSON.stringify(cut.lastWhole)}, cut item ${JSON.stringify(cut.cutRow)}`);
    for (const scheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      await frames(page);
      await page.screenshot({ path: testInfo.outputPath(`sb4-cut-${size.width}x${size.height}-${scheme}.png`) });
    }
  });
}

test("1240 x 840 with Research open: the cut and the fade survive a tuck, a wider window and a second bring-back", async ({ page }) => {
  await page.setViewportSize({ width: 1240, height: 840 });
  await create(page, "List cut return");
  await seed(page);
  // Research opens from its heading; WS-1 tucks the sidebar.
  await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  await expect(page.locator(".research-aside")).toBeVisible();
  await page.mouse.move(700, 400);
  await expect(page.locator(".sidebar-shell")).toHaveClass(/is-overlay/);
  // Toggle sidebar (its shortcut; the shown overlay covers the top bar's button) brings it back docked.
  await page.keyboard.press("Meta+Backslash");
  await expect(page.locator(".sidebar-shell")).toHaveClass(/is-pinned/);
  // Scroll the list a little with the wheel, so a row is cut at the bottom and some content lies above too.
  const list = (await page.locator(".sidebar-groups").boundingBox())!;
  await page.mouse.move(list.x + list.width / 2, list.y + list.height / 2);
  await page.mouse.wheel(0, 8);
  await expect.poll(() => page.locator(".sidebar-groups").evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
  await page.mouse.move(700, 400);
  const before = await measure(page, "return: before, docked at 1240");
  expect(before.cutRow, "a row is cut at the bottom").not.toBeNull();
  expect(before.fadeAttr).toBe(true);

  await page.setViewportSize({ width: 1600, height: 900 });
  await expect(page.locator(".sidebar-shell")).toHaveClass(/is-pinned/);
  await measure(page, "return: middle, 1600 x 900");
  await page.setViewportSize({ width: 1240, height: 840 });
  await expect(page.locator(".sidebar-shell")).toHaveClass(/is-overlay/);
  await page.locator("header.topbar").getByRole("button", { name: "Toggle sidebar" }).click();
  await expect(page.locator(".sidebar-shell")).toHaveClass(/is-pinned/);
  await page.mouse.move(700, 400);
  const after = await measure(page, "return: after, brought back again at 1240");
  expect(Math.abs(after.scrollTop - before.scrollTop), "the list's scroll is kept").toBeLessThanOrEqual(1);
  expect(after.cutRow?.id, "the same row is cut").toBe(before.cutRow!.id);
  expect(after.fadeAttr, "the fade is still drawn").toBe(true);
  expect(after.mask).not.toBe("none");
});
