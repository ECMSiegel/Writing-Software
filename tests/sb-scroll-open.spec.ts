import { expect, test, type Page } from "@playwright/test";
import { create } from "./pages-helpers";

// SB-3 (0.7.0, ledger SB-e): the sidebar's group list opens at its top, and a row's menu does not move it. Every state
// is reached by a person's steps through `page.mouse` / the keyboard at a row that is in view (a Playwright
// `locator.click` on a row below the cut would scroll the list itself), with the pointer parked afterwards.

/** Five sections (one empty), three fragments and six sources: a list taller than the window. Reloads. */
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

/** The list's scroll and whether the Manuscript heading lies inside the list's rect. */
async function listState(page: Page) {
  await frames(page);
  return page.evaluate(() => {
    const groups = document.querySelector<HTMLElement>(".sidebar-groups")!;
    const g = groups.getBoundingClientRect();
    const h = document.querySelector('.sidebar-group[data-group="manuscript"] .group-heading')!.getBoundingClientRect();
    return { scrollTop: groups.scrollTop, headingInside: h.top >= g.top - 0.5 && h.bottom <= g.bottom + 0.5, cut: groups.scrollHeight > groups.clientHeight };
  });
}

async function expectTop(page: Page, state: string) {
  const s = await listState(page);
  console.log(`SB-3 ${state}: ${JSON.stringify(s)}`);
  expect(s.scrollTop, `${state}: the list is at its top`).toBe(0);
  expect(s.headingInside, `${state}: the Manuscript heading is inside the list`).toBe(true);
}

/** The centre of the first source row (not the heading, which also has a data-row-id) that lies whole inside the list, or null. */
function sourceInView(page: Page) {
  return page.evaluate(() => {
    const g = document.querySelector(".sidebar-groups")!.getBoundingClientRect();
    for (const row of document.querySelectorAll<HTMLElement>('.sidebar-group[data-group="research"] button.entry-main[data-row-id^="src-"]')) {
      const r = row.getBoundingClientRect();
      if (r.height > 0 && r.top >= g.top && r.bottom <= g.bottom)
        return { id: row.dataset.rowId!, x: r.left + r.width / 2, y: r.top + r.height / 2 };
    }
    return null;
  });
}

/** Parks the pointer: at (0, 0), or inside the sidebar's top edge while it is an overlay (leaving it hides it). */
async function park(page: Page) {
  const overlay = (await page.locator(".sidebar-shell.is-overlay").count()) > 0;
  await page.mouse.move(overlay ? 8 : 0, overlay ? 48 : 0);
}

async function mouseAt(page: Page, selector: string, button: "left" | "right" = "left") {
  const box = await page.locator(selector).first().boundingBox();
  await page.mouse.click(box!.x + box!.width / 2, box!.y + box!.height / 2, { button });
}

for (const size of [{ width: 862, height: 682 }, { width: 1240, height: 840 }]) {
  test(`${size.width} x ${size.height}: the list opens at its top and a source row's menu, Escape and Option+Down do not move it`, async ({ page }, testInfo) => {
    await page.setViewportSize(size);
    await page.emulateMedia({ colorScheme: "light" });
    await create(page, `Sidebar scroll ${size.width}`);
    await seed(page);
    // At 862 x 682 the sidebar is tucked: a person shows it with its button.
    if (await page.locator(".sidebar-shell.is-overlay").count()) {
      await mouseAt(page, 'button[aria-label="Show sidebar"]');
      const shown = page.locator(".sidebar-shell.is-revealed .sidebar");
      await expect(shown).toBeVisible();
      // Wait for the slide in to finish before the pointer moves (it hides when the pointer leaves it).
      await expect.poll(async () => (await shown.boundingBox())?.x).toBe(0);
      console.log("SB-3 sidebar tucked: shown with Show sidebar");
    }
    await park(page);
    const first = await listState(page);
    expect(first.cut, "the list is taller than its room").toBe(true);
    await expectTop(page, "(a) first open");
    await page.screenshot({ path: testInfo.outputPath(`sb3-open-light-${size.width}x${size.height}.png`) });

    // A source row whole in view; if none, a person collapses the groups above it with their chevrons.
    let source = await sourceInView(page);
    for (const group of ["fragments", "manuscript"]) {
      if (source) break;
      await mouseAt(page, `.sidebar-group[data-group="${group}"] [aria-expanded]`);
      await park(page);
      // The rows close over a moment: the rows below are measured where they come to rest.
      await page.waitForFunction(() => document.getAnimations().length === 0);
      source = await sourceInView(page);
      console.log(`SB-3 collapsed ${group} to bring a source into view`);
    }
    expect(source, "a source row is whole in view").not.toBeNull();
    await page.mouse.click(source!.x, source!.y, { button: "right" });
    await expect(page.getByRole("menu")).toBeVisible();
    // The source's own menu (Open is its first item), not a heading's.
    await expect(page.getByRole("menuitem", { name: "Open", exact: true })).toBeVisible();
    await expectTop(page, "(c) right click on a source row, menu open");
    await page.screenshot({ path: testInfo.outputPath(`sb3-menu-light-${size.width}x${size.height}.png`) });
    await page.keyboard.press("Escape");
    await expect(page.getByRole("menu")).toHaveCount(0);
    await expect(page.locator(`.sidebar button.entry-main[data-row-id="${source!.id}"]`)).toBeFocused();
    await expectTop(page, "(d) Escape closes the menu");
    await page.keyboard.press("Alt+ArrowDown");
    await expectTop(page, "(e) Option+Down on the row");

    await mouseAt(page, '.sidebar-bottom-groups .sidebar-group[data-group="history"] .group-title');
    await park(page);
    await expectTop(page, "(b) a click on History");
    await page.emulateMedia({ colorScheme: "dark" });
    await page.screenshot({ path: testInfo.outputPath(`sb3-history-dark-${size.width}x${size.height}.png`) });
  });
}

test("2560 x 1415: the list is not cut, so there is nothing to scroll (picture)", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 2560, height: 1415 });
  await page.emulateMedia({ colorScheme: "light" });
  await create(page, "Sidebar scroll wide");
  await seed(page);
  await page.mouse.move(0, 0);
  const s = await listState(page);
  console.log(`SB-3 2560: ${JSON.stringify(s)}`);
  expect(s.cut).toBe(false);
  await page.screenshot({ path: testInfo.outputPath("sb3-open-light-2560x1415.png") });
});
