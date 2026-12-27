import { test, expect, type Page, type TestInfo } from "@playwright/test";
import { openProjectWithEntry } from "./layout-helpers";
import { atPictureDay, COLOR_PALETTE, importSources, lookSettings, observationsOf, ready, readSetup } from "./helpers/pictures";
import { mockCrossref } from "./helpers/crossref";
import { SURFACES, settle } from "./helpers/galleryStates";
import { setPageView } from "./pages-helpers";
import { openSettings, closeSettings, showTuckedSidebar, openList } from "./helpers/settings";
import { insertAction, toolbarControl } from "./helpers/toolbarMenus";
import { row as sidebarRow } from "./helpers/sidebar";
import { png } from "./helpers/png";

// Writing Software 0.7.0: the before-pictures of the combined scenes CS-1 to CS-8 (master FIN-3).
// Only runs with W07_BASELINE=1 (the other runs skip the case):
//   W07_BASELINE=1 PLAYWRIGHT_PREVIEW=1 npm run test:e2e -- tests/w07-scenes.spec.ts --trace off --output <folder>
// Writes into this test's own output folder: <scene>-<w>x<h>-<scheme>.png (46) and manifest.json (one record per
// picture, setup apart from observations, plus the scene id CS-1 to CS-8). Every picture gets its own browser
// context, so no setting is inherited. Isolated browser storage only. Each scene returns its inputs (setup:
// what a replay sets up, the same on every tree) apart from what it measured (observations.scene).

const SCHEMES = ["light", "dark"] as const;
type Scheme = (typeof SCHEMES)[number];
type Extra = Record<string, unknown>;
/** What a scene returns: its inputs (into setup) and what it measured (into observations.scene). */
type Taken = { setup: Extra; scene: Extra };

const groupTitle = (page: Page, name: string) =>
  page.locator(".group-title").filter({ hasText: new RegExp(`^${name}$`) });
// With PW_NO_SEED=1 a new project scrolls through its sections: each has its own editor, the newest last.
const editorBox = (page: Page) => page.getByRole("textbox", { name: /^Writing editor(, (?!.* pane$).*)?$/ }).last();

// ---------- borrowed helpers (copied, never imported from another spec) ----------

/** tests/my-images.spec.ts insertImage: types a line, inserts figure.png; keepOpen leaves the description field open. */
async function insertImage(page: Page, keepOpen = false) {
  const editor = editorBox(page);
  await editor.click();
  await page.keyboard.type(" Before the picture.");
  const button = await toolbarControl(page, "Insert image");
  const chooser = page.waitForEvent("filechooser");
  await button.click();
  await (await chooser).setFiles({ name: "figure.png", mimeType: "image/png", buffer: png(400, 200, (x) => (x < 200 ? [70, 110, 160] : [200, 150, 80])) });
  const alt = page.locator('input[aria-label="Image alternative text"]');
  await expect(alt).toBeVisible();
  await alt.fill("Two colours");
  if (!keepOpen) {
    await alt.press("Enter");
    await expect(editor.locator("figure.doc-image img")).toBeVisible();
  }
  return alt;
}

/** Seeds a storage value before the first page load (isolated browser storage only). */
function seed(page: Page, entries: Record<string, string>) {
  return page.addInitScript((all) => {
    for (const [k, v] of Object.entries(all)) localStorage.setItem(k, v);
  }, entries);
}
// tests/floating.spec.ts seedFloating: folio.workspace.sidebar holds { floating }.
const FLOATING = (on: boolean) => ({ "folio.workspace.sidebar": JSON.stringify({ floating: on }) });
// tests/my-defaults.spec.ts: the Futura entry of src/fonts/registry.ts, stored raw.
// The marker keeps src/fonts/migrateInterfaceFont.ts from turning a stored Futura back into System on the first load.
const FUTURA_STORAGE = {
  "folio.workspace.interfaceFont": 'Futura, "Avenir Next", -apple-system, BlinkMacSystemFont, sans-serif',
  "personal-word.migrated.systemFont": "1",
};
/** tests/my-research.spec.ts: the side panel's resize handle, keyed to its 260 px minimum. */
async function keyAsideTo260(page: Page) {
  const handle = page.getByRole("separator", { name: "Resize side panel" });
  await handle.focus();
  for (let i = 0; i < 120 && (await handle.getAttribute("aria-valuenow")) !== "260"; i++) await page.keyboard.press("ArrowRight");
  for (let i = 0; i < 120 && (await handle.getAttribute("aria-valuenow")) !== "260"; i++) await page.keyboard.press("ArrowLeft");
  await expect(handle).toHaveAttribute("aria-valuenow", "260");
}

/** tests/my-third-pane.spec.ts addSection (focuses the new section). */
async function addSection(page: Page, title: string, text?: string) {
  await showTuckedSidebar(page);
  await page.getByRole("button", { name: "New section", exact: true }).click();
  await page.getByLabel("Title", { exact: true }).fill(title);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  if (text) {
    // The section before it answers to editorBox until the new one stands on the page.
    if (process.env.PW_NO_SEED === "1") await expect(page.getByRole("textbox", { name: `Writing editor, ${title}`, exact: true })).toBeVisible();
    await editorBox(page).fill(text);
    await expect(page.getByText("Saved", { exact: true })).toBeVisible({ timeout: 10_000 });
  }
}

/** tests/projects-screen.spec.ts / ob-outline.spec.ts: projects seeded in browser preview storage, with section text. */
async function seedProjects(page: Page, projects: { id: string; title: string; text: string; updated: string }[]) {
  await page.goto("/");
  await page.evaluate((seeds) => {
    for (const s of seeds) {
      const entry = {
        id: `${s.id.slice(0, 8)}-0000-4000-8000-000000000000`,
        kind: "section",
        title: "First section",
        content: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: s.text }] }] },
        text: s.text,
        updatedAt: s.updated,
        origin: null,
      };
      localStorage.setItem(
        "folio.preview.project." + s.id,
        JSON.stringify({ id: s.id, title: s.title, createdAt: s.updated, updatedAt: s.updated, revision: 1, order: [entry.id], entries: [entry] }),
      );
    }
    localStorage.setItem("folio.preview.library", JSON.stringify({ version: 1, folders: [], placement: {}, order: {} }));
    localStorage.setItem("folio.workspace.library", JSON.stringify({ sort: "name", reverse: false }));
  }, projects);
  await page.reload();
  await expect(page.locator(".project-row")).toHaveCount(projects.length);
}
const FIVE = [
  { id: "a1111111-1111-4111-8111-111111111111", title: "Harbor Lights", text: "Gulls over the water at dawn.", updated: "2026-03-01T12:00:00.000Z" },
  { id: "b2222222-2222-4222-8222-222222222222", title: "Meadow Notes", text: "A lantern hung from the gate all night.", updated: "2026-03-02T12:00:00.000Z" },
  { id: "c3333333-3333-4333-8333-333333333333", title: "Quarry Draft", text: "The orchard behind the quarry was empty.", updated: "2026-03-03T12:00:00.000Z" },
  { id: "d4444444-4444-4444-8444-444444444444", title: "Orchard Diary", text: "Rain again; the ladders stayed in the barn.", updated: "2026-03-04T12:00:00.000Z" },
  { id: "e5555555-5555-4555-8555-555555555555", title: "Tidal Essay", text: "Salt, kelp and the long grey shore.", updated: "2026-03-05T12:00:00.000Z" },
];
async function search(page: Page, text: string) {
  await page.getByRole("button", { name: "Search projects", exact: true }).click();
  const input = page.getByRole("searchbox", { name: "Filter projects by title" });
  await expect(input).toBeFocused();
  await input.fill(text);
  // The text search waits 150 ms, then looks; wait until it has an answer.
  await expect(page.getByRole("status").filter({ hasText: "Searching…" })).toHaveCount(0, { timeout: 10_000 });
  await page.waitForTimeout(400);
}

// ---------- the scenes ----------

type Scene = {
  name: string;
  cs: string;
  /** Pictures to take: [w, h] pairs, each light and dark. */
  sizes: [number, number][];
  /** The context starts at this size when it differs from the picture's size (the scene resizes itself). */
  startSize?: [number, number];
  /** Returns the scene's inputs and, apart, what it measured. */
  run: (page: Page, w: number, h: number) => Promise<Taken>;
};

async function floatingResearchFind(page: Page, floating: boolean): Promise<Taken> {
  // Borrowed: tests/floating.spec.ts (seedFloating, mockCrossref, citeDoiInCard: floating Research is the one-citation card), tests/my-images.spec.ts insertImage, tests/my-find.spec.ts (Cmd+F).
  await seed(page, FLOATING(floating));
  await mockCrossref(page);
  await openProjectWithEntry(page, "Gallery project");
  await setPageView(page, true);
  await insertImage(page);
  await showTuckedSidebar(page);
  await groupTitle(page, "Research").click();
  let researchSurface: string;
  if (floating) {
    // With room in the right margin the Research heading opens the one-citation card, not the panel.
    const card = page.locator(".citation-card");
    await expect(card).toBeVisible();
    await page.getByLabel("DOI, ISBN or web address", { exact: true }).fill("10.1234/example");
    await card.getByRole("button", { name: "Look up", exact: true }).click();
    await expect(card).toHaveAttribute("data-stage", "preview");
    researchSurface = "citation card, preview stage";
  } else {
    await expect(page.locator(".research-aside")).toBeVisible();
    await page.getByRole("textbox", { name: "DOI, ISBN, or web address" }).fill("10.1234/example");
    await page.getByRole("button", { name: "Look up", exact: true }).click();
    await expect(page.locator(".research-status")).toHaveText("Found on Crossref -- review the details");
    researchSurface = "research aside, found source under review";
  }
  await settle(page);
  await editorBox(page).click();
  await page.keyboard.press("ControlOrMeta+f");
  const find = page.getByRole("textbox", { name: "Find", exact: true });
  await expect(find).toBeVisible();
  await find.fill("picture");
  await expect(page.getByRole("status").filter({ hasText: /\d+ of \d+/ }).first()).toBeVisible();
  return {
    setup: {
      floatingRequested: floating,
      pageView: "Page view",
      picture: "figure.png 400 x 200, description 'Two colours'",
      researchSurface,
      openSource: "Narrative Structure in Practice (mocked Crossref DOI 10.1234/example)",
      findQuery: "picture",
      focusAction: "typed in the Find box",
    },
    scene: { floatingActive: await page.locator(".sidebar-shell").evaluate((el) => el.classList.contains("is-floating")) },
  };
}

async function researchNarrow(page: Page, futura: boolean): Promise<Taken> {
  // Borrowed: tests/my-research.spec.ts (keys the handle to 260), tests/fp-research-rail.spec.ts importSources, tests/my-defaults.spec.ts (Futura stored).
  if (futura) await seed(page, FUTURA_STORAGE);
  await openProjectWithEntry(page, "Gallery project");
  await showTuckedSidebar(page);
  await groupTitle(page, "Research").click();
  await expect(page.locator(".research-panel")).toBeVisible();
  await importSources(page, 5);
  await page.getByRole("button", { name: "Enter manually" }).click();
  await page.getByRole("button", { name: "Source type", exact: true }).click();
  await page.getByRole("option", { name: "Journal article", exact: true }).click();
  await page.getByLabel("Title", { exact: true }).fill("Interior Chinatown");
  await page.getByLabel("Authors", { exact: true }).fill("Charles Yu\nMaya Okafor");
  const journal = "Journal of Estuarine Coastal and Shelf Science Studies in Tidal Reach.";
  await page.getByLabel("Journal", { exact: true }).fill(journal);
  await page.getByLabel("Year", { exact: true }).fill("2020");
  await keyAsideTo260(page);
  await settle(page);
  // keyAsideTo260 asserted the handle reads 260, so the width is an input here.
  return {
    setup: {
      sources: 6,
      openSource: "Interior Chinatown",
      authors: 2,
      journalNameLength: journal.length,
      asideWidth: "260",
      interfaceFontRequested: futura ? "Futura" : "System",
      focusAction: "keyed the resize handle to 260",
    },
    scene: {},
  };
}

async function threeWriters(page: Page, w: number, h: number): Promise<Taken> {
  // Borrowed: tests/my-third-pane.spec.ts (threePanes, beside), tests/split-view.spec.ts.
  await openProjectWithEntry(page, "Gallery project");
  await addSection(page, "Two", "The second writer's words.");
  await addSection(page, "Three", "The third writer's words.");
  await sidebarRow(page, "Opening").click();
  await sidebarRow(page, "Two").click({ modifiers: ["ControlOrMeta"] });
  await expect(page.locator(".split-pane")).toHaveCount(2);
  await sidebarRow(page, "Three").click({ modifiers: ["ControlOrMeta"] });
  await expect(page.locator(".split-pane")).toHaveCount(3);
  const at2560 = await page.locator(".split-pane").evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().width)));
  if (w !== 2560) await page.setViewportSize({ width: w, height: h });
  await settle(page);
  await expect(page.locator(".split-pane")).toHaveCount(3);
  const titles = await page.locator(".split-pane-title").allInnerTexts();
  expect(titles).toEqual(["Opening", "Two", "Three"]);
  const widths = await page.locator(".split-pane").evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().width)));
  return {
    setup: { writers: 3, sections: ["Opening", "Two", "Three"], resizedFrom2560To: w === 2560 ? null : `${w}x${h}`, focusAction: "Ctrl-clicked the third section" },
    scene: { titles, paneWidthsAt2560: at2560, paneWidthsNow: widths },
  };
}

async function twoWritersUnequal(page: Page): Promise<Taken> {
  await openProjectWithEntry(page, "Gallery project");
  await addSection(page, "Two", "The second writer's words.");
  await sidebarRow(page, "Opening").click();
  await sidebarRow(page, "Two").click({ modifiers: ["ControlOrMeta"] });
  await expect(page.locator(".split-pane")).toHaveCount(2);
  const divider = page.getByRole("separator", { name: "Resize split view" });
  await divider.focus();
  for (let i = 0; i < 20 && Number(await divider.getAttribute("aria-valuenow")) < 70; i++) await page.keyboard.press("ArrowRight");
  const now = Number(await divider.getAttribute("aria-valuenow"));
  expect(now).toBeGreaterThanOrEqual(68);
  expect(now).toBeLessThanOrEqual(72);
  return { setup: { writers: 2, dividerRequestedPercent: 70, focusAction: "keyed the divider to 70%" }, scene: { dividerPercent: now } };
}

async function tableNoticeMore(page: Page): Promise<Taken> {
  // Borrowed: tests/my-undo.spec.ts (a section delete shows the Undo notice), tests/my-tables.spec.ts / galleryStates (Insert table), galleryStates "more-formatting-narrow".
  await openProjectWithEntry(page, "Gallery project");
  const more = page.getByRole("button", { name: "More formatting", exact: true });
  await insertAction(page, "Insert table");
  await expect(editorBox(page).locator("table")).toBeVisible();
  if ((await more.getAttribute("aria-expanded")) === "true") await more.click();
  await addSection(page, "Temporary section");
  await page.getByRole("button", { name: "Delete section", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const undo = page.locator(".notice").getByRole("button", { name: "Undo", exact: true });
  await expect(undo).toBeVisible();
  await expect(editorBox(page).locator("table")).toBeVisible();
  await editorBox(page).locator("table td").first().click();
  await expect(undo).toBeVisible();
  await more.click();
  await expect(more).toHaveAttribute("aria-expanded", "true");
  await expect(undo).toBeVisible();
  return { setup: { table: "open, caret in first cell", deletedSection: "Temporary section", noticeShown: true, moreOpen: true, focusAction: "clicked More formatting" }, scene: {} };
}

async function imageDescription(page: Page): Promise<Taken> {
  // Borrowed: tests/my-images.spec.ts insertImage (the description field right after the picture is chosen).
  await openProjectWithEntry(page, "Gallery project");
  const alt = await insertImage(page, true);
  await expect(alt).toBeFocused();
  return { setup: { surface: "image alternative text field, open", picture: "figure.png 400 x 200", typed: "Two colours", focusAction: "typed the description" }, scene: {} };
}

async function wrappedFooter(page: Page): Promise<Taken> {
  // Borrowed: tests/my-footer-order.spec.ts (openSettings Writing, footer item checkboxes). Inputs fixed below.
  await seed(page, FUTURA_STORAGE);
  const ed = await openProjectWithEntry(page, "Gallery project");
  await setPageView(page, true);
  await ed.click();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.insertText(Array.from({ length: 1250 }, (_, i) => `word${i}`).join(" "));
  await expect(page.getByText("Saved", { exact: true })).toBeVisible({ timeout: 10_000 });
  const dialog = await openSettings(page, "Writing");
  const items = ["Character count", "Reading time (250 words a minute)", "Words this session", "Words selected (only while text is selected)"];
  await openList(page, "footer.items");
  for (const label of items) await dialog.getByLabel(label).check();
  await page.keyboard.press("Escape");
  await closeSettings(page);
  await ed.click();
  await page.keyboard.press("ControlOrMeta+a");
  await settle(page);
  // Recorded, never asserted: the control proved two rows (notes), and a later card may unwrap the footer.
  // A new row starts when an item's top is more than half its height below the current row's top.
  const geometry = await page.locator(".pane-footer").first().evaluate((el) => {
    const kids = Array.from(el.children).filter((c) => c.getBoundingClientRect().width > 0);
    const boxes = kids.map((c) => c.getBoundingClientRect());
    let rows = 0;
    let rowTop = -Infinity;
    for (const r of [...boxes].sort((a, b) => a.top - b.top)) {
      if (r.top - rowTop > r.height / 2) {
        rows++;
        rowTop = r.top;
      }
    }
    return { items: kids.map((c) => (c.textContent ?? "").trim()), tops: boxes.map((r) => Math.round(r.top)), rows, footerHeight: Math.round(el.getBoundingClientRect().height), footerWidth: Math.round(el.getBoundingClientRect().width) };
  });
  return {
    setup: { footerItemsChosen: ["pages", "words", ...items], interfaceFontRequested: "Futura", words: 1250, selection: "all text selected", focusAction: "Select all in the editor" },
    scene: { footerGeometry: geometry, footerRows: geometry.rows },
  };
}

async function projectsSearch(page: Page, query: string | null, pick: boolean): Promise<Taken> {
  await seedProjects(page, FIVE);
  if (query !== null) await search(page, query);
  let picked: string[] = [];
  const toPick = pick ? ["Harbor Lights", "Meadow Notes", "Quarry Draft"] : [];
  if (pick) {
    for (const [i, title] of toPick.entries()) {
      await page.locator(".project-row").filter({ hasText: title }).locator(".outline-open").click({ modifiers: ["Meta"] });
      picked = await page.locator(".outline-row[data-selected]").evaluateAll((rows) => rows.map((r) => r.querySelector(".project-name, .folder-name")!.textContent!.trim()));
      expect(picked).toHaveLength(i + 1);
    }
  }
  return {
    setup: {
      projects: FIVE.map((p) => p.title),
      query,
      rowsPicked: toPick,
      focusAction: pick ? "Cmd-clicked the third row" : query === null ? "none" : "typed in the search box",
    },
    scene: {
      rowsShown: await page.locator(".project-row").count(),
      textResultsShown: await page.locator(".search-result-project").count(),
      selectedRows: picked,
    },
  };
}

async function settingsSearch(page: Page): Promise<Taken> {
  // Borrowed: tests/my-settings-tabs.spec.ts (the Search settings box), tests/helpers/settings.ts.
  await openProjectWithEntry(page, "Gallery project");
  const dialog = await openSettings(page);
  await dialog.getByRole("searchbox", { name: "Search settings" }).fill("typeface");
  await expect(page.getByRole("region", { name: "Search results" })).toBeVisible();
  return { setup: { query: "typeface", focusAction: "typed in Search settings" }, scene: {} };
}

async function shortcutRefusal(page: Page): Promise<Taken> {
  // Borrowed: tests/shortcuts.spec.ts (openShortcuts, the reserved-chord refusal).
  await openProjectWithEntry(page, "Gallery project");
  await openSettings(page, "Shortcuts");
  const section = page.getByRole("region", { name: "Shortcuts" });
  await expect(section).toBeVisible();
  const closed = section.locator('button[aria-expanded="false"]');
  while ((await closed.count()) > 0) await closed.first().click();
  const row = section.locator('[data-shortcut="focusMode"]');
  await row.getByRole("button", { name: "Change" }).click();
  await page.keyboard.press("Meta+c");
  const status = section.getByRole("status");
  await expect(status).toHaveText("Focus mode: That shortcut is reserved by macOS.");
  await row.scrollIntoViewIfNeeded();
  return { setup: { chord: "Cmd+C", row: "Focus mode", focusAction: "pressed Cmd+C while recording" }, scene: { refusal: (await status.textContent())?.trim() } };
}

/** What the page's root says about the look and palette (measured). */
const rootLook = (page: Page) =>
  page.evaluate(() => ({
    htmlStyleHasPaper: (document.documentElement.getAttribute("style") ?? "").includes("--paper"),
    dataPalette: document.documentElement.getAttribute("data-palette"),
  }));

async function lookEditor(page: Page, look: string | null, palette: boolean, extra?: (page: Page) => Promise<Extra>): Promise<Taken> {
  // Borrowed: tests/my-looks.spec.ts (the stored look.id), tests/appearance.spec.ts (the stored Color palette), galleryStates richProject.
  await seed(page, { ...(look ? lookSettings(look) : {}), ...(palette ? COLOR_PALETTE : {}) });
  await openProjectWithEntry(page, "Gallery project");
  await addSection(page, "Chapter two", "The second chapter begins here.");
  await sidebarRow(page, "Opening").click();
  const more = extra ? await extra(page) : {};
  return { setup: { look, palette: palette ? "color" : "plain", ...more }, scene: await rootLook(page) };
}

const SCENES: Scene[] = [
  { name: "cs1-floating-research-find", cs: "CS-1", sizes: [[2560, 1415]], run: (p) => floatingResearchFind(p, true) },
  { name: "cs1-ordinary-research-find", cs: "CS-1", sizes: [[2560, 1415]], run: (p) => floatingResearchFind(p, false) },
  { name: "cs2-research-260-system", cs: "CS-2", sizes: [[850, 600], [1240, 840]], run: (p) => researchNarrow(p, false) },
  { name: "cs2-research-260-futura", cs: "CS-2", sizes: [[850, 600]], run: (p) => researchNarrow(p, true) },
  { name: "cs3-three-writers", cs: "CS-3", sizes: [[1240, 840], [2560, 1415]], startSize: [2560, 1415], run: threeWriters },
  { name: "cs3-two-writers-unequal", cs: "CS-3", sizes: [[1240, 840]], run: (p) => twoWritersUnequal(p) },
  { name: "cs4-table-notice-more", cs: "CS-4", sizes: [[850, 600]], run: (p) => tableNoticeMore(p) },
  { name: "cs4-image-description", cs: "CS-4", sizes: [[850, 600]], run: (p) => imageDescription(p) },
  { name: "cs4-wrapped-footer", cs: "CS-4", sizes: [[850, 600]], run: (p) => wrappedFooter(p) },
  { name: "cs5-search-title", cs: "CS-5", sizes: [[1240, 840]], run: (p) => projectsSearch(p, "Harbor", false) },
  { name: "cs5-search-body", cs: "CS-5", sizes: [[1240, 840]], run: (p) => projectsSearch(p, "lantern", false) },
  { name: "cs5-search-both", cs: "CS-5", sizes: [[1240, 840]], run: (p) => projectsSearch(p, "orchard", false) },
  { name: "cs5-search-none", cs: "CS-5", sizes: [[1240, 840]], run: (p) => projectsSearch(p, "zeppelin", false) },
  { name: "cs5-selected", cs: "CS-5", sizes: [[1240, 840]], run: (p) => projectsSearch(p, null, true) },
  { name: "cs7-settings-search", cs: "CS-7", sizes: [[850, 600]], run: (p) => settingsSearch(p) },
  { name: "cs7-shortcut-refusal", cs: "CS-7", sizes: [[850, 600]], run: (p) => shortcutRefusal(p) },
  {
    name: "cs8-sepia-find",
    cs: "CS-8",
    sizes: [[1240, 840]],
    run: (p) =>
      lookEditor(p, "sepia", false, async (page) => {
        // Opening holds "The opening paragraph of the first section." (openProjectWithEntry): "section" hits once.
        await editorBox(page).click();
        await page.keyboard.press("ControlOrMeta+f");
        const find = page.getByRole("textbox", { name: "Find", exact: true });
        await expect(find).toBeVisible();
        await find.fill("section");
        const status = page.getByRole("status").filter({ hasText: /\d+ of \d+/ });
        await expect.poll(async () => (await status.first().textContent())?.trim(), { timeout: 10_000 }).toBe("1 of 1");
        return { findQuery: "section", findStatus: "1 of 1", focusAction: "typed in the Find box" };
      }),
  },
  {
    name: "cs8-night-new-project",
    cs: "CS-8",
    sizes: [[1240, 840]],
    run: async (p) => {
      await seed(p, lookSettings("night"));
      await SURFACES.find((s) => s.name === "new-project-menu")!.run(p);
      return { setup: { look: "night", surface: "Start new project panel open on the Projects page", focusAction: "clicked Start new project" }, scene: await rootLook(p) };
    },
  },
  { name: "cs8-high-contrast", cs: "CS-8", sizes: [[1240, 840]], run: (p) => lookEditor(p, "high-contrast", false) },
  { name: "cs8-paper", cs: "CS-8", sizes: [[1240, 840]], run: (p) => lookEditor(p, "paper", false) },
  { name: "cs8-color", cs: "CS-8", sizes: [[1240, 840]], run: (p) => lookEditor(p, null, true) },
];

// ---------- readiness and setup ----------

/** The boxes the readiness check and the observations follow: the baseline's, plus each scene's defining surface. */
const SURFACE_BOXES = ".topbar, .sidebar-shell, .writer, .editor-paper, .research-aside, .split-pane, .format-bar, .project-settings, .manuscript-read, .library, .citation-card, .popover, [role=region][aria-label='Search results']";

async function setupOf(page: Page, scene: Scene, width: number, height: number, scheme: Scheme, inputs: Extra) {
  const read = await readSetup(page);
  return {
    fixture: `tests/w07-scenes.spec.ts scene "${scene.name}" (${scene.cs}; project "Gallery project" unless the scene says otherwise)`,
    fixtureVersion: "0.7.0 baseline, commit a89e9f3",
    viewport: { width, height },
    scheme,
    reducedMotion: "reduce",
    requestedZoom: null as number | null,
    ...read,
    ...inputs,
  };
}

// ---------- the test ----------

type Record_ = {
  scene: string;
  cs: string;
  size: string;
  scheme: Scheme;
  file: string;
  taken: boolean;
  status: "taken" | "failed";
  error?: string;
  setup?: unknown;
  observations?: unknown;
};

test.describe("W0-C combined scenes", () => {
  test.skip(!process.env.W07_BASELINE, "combined scenes' before-pictures: run with W07_BASELINE=1");
  test.use({ reducedMotion: "reduce" });

  test("the 46 before-pictures of the combined scenes and their manifest", async ({ browser }, testInfo: TestInfo) => {
    test.setTimeout(60 * 60_000);
    const baseURL = testInfo.project.use.baseURL!;
    const manifest: Record<string, Record_> = {};
    const failures: string[] = [];

    for (const scene of SCENES) {
      for (const scheme of SCHEMES) {
        for (const [w, h] of scene.sizes) {
          const key = `${scene.name}-${w}x${h}-${scheme}`;
          const file = `${key}.png`;
          const [sw, sh] = scene.startSize ?? [w, h];
          const context = await browser.newContext({ baseURL, viewport: { width: sw, height: sh }, colorScheme: scheme, reducedMotion: "reduce" });
          await atPictureDay(context);
          const page = await context.newPage();
          // Every wait is bounded, so one stuck scene fails by name instead of holding the run (waitForFunction has no default limit otherwise).
          page.setDefaultTimeout(20_000);
          try {
            const taken = await scene.run(page, w, h);
            await ready(page, SURFACE_BOXES);
            await page.screenshot({ path: testInfo.outputPath(file) });
            manifest[key] = {
              scene: scene.name,
              cs: scene.cs,
              size: `${w}x${h}`,
              scheme,
              file,
              taken: true,
              status: "taken",
              setup: await setupOf(page, scene, w, h, scheme, taken.setup),
              observations: { ...(await observationsOf(page, [...SURFACE_BOXES.split(", "), ".find-bar", ".pane-footer", ".notice"], true)), scene: taken.scene },
            };
          } catch (error) {
            const message = String((error as Error).message ?? error).split("\n").slice(0, 4).join(" | ");
            manifest[key] = { scene: scene.name, cs: scene.cs, size: `${w}x${h}`, scheme, file, taken: false, status: "failed", error: message };
            failures.push(`${key}: ${message}`);
          } finally {
            await context.close();
            console.log(`${key}: ${manifest[key]?.status}${manifest[key]?.error ? " -- " + manifest[key].error : ""}`);
          }
        }
      }
    }

    const { writeFileSync } = await import("node:fs");
    writeFileSync(testInfo.outputPath("manifest.json"), JSON.stringify(manifest, null, 2));
    expect(Object.keys(manifest)).toHaveLength(46);
    expect(failures).toEqual([]);
  });
});
