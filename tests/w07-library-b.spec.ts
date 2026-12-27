import { test, expect, type Page, type TestInfo } from "@playwright/test";
import { openProjectWithEntry } from "./layout-helpers";
import { atPictureDay, chordOf, COLOR_PALETTE, importSources, lookSettings, putSidebarAway, ready } from "./helpers/pictures";
import { SURFACES } from "./helpers/galleryStates";
import { setPageView, create } from "./pages-helpers";
import { openSettings, showTuckedSidebar } from "./helpers/settings";
import { seedComments } from "./helpers/commentFixtures";
import { showComments } from "./helpers/commentView";
import { seedSections } from "./helpers/sectionScroll";

// Writing Software 0.7.0, picture library part B: items 24 to 46 of docs/agent-work/2026-12-19-picture-library/GAPS.md
// (the Projects page with folders and pins, its menus and dialogs, the damaged-journal and recovery notices, Comments,
// Fragments, Snapshots and history, Continuous and Focus views, three Research dialogs, twelve old-gallery screens,
// and the looks / Color palette on six new scenes): 82 pictures, each light and dark.
// Only runs with W07_BASELINE=1 (the other runs skip the case):
//   W07_BASELINE=1 PLAYWRIGHT_PREVIEW=1 npm run test:e2e -- tests/w07-library-b.spec.ts --trace off --output <folder>
// Writes into this test's own output folder: <scene>-<w>x<h>-<scheme>.png and manifest.json (id-free, no times).
// Every picture gets its own browser context, so no setting is inherited. Isolated browser storage only.
// Set-up is copied from the specs named beside each scene; the wide size is 2560 x 1415 as in the old library.
//
// Not pictured on purpose: the PDF preview dialog of the Export popover (GAPS.md section 7, unsure), the folder-row menu
// of item 26 (GAPS.md counts only the project row's menu: 2 pictures).

const SCHEMES = ["light", "dark"] as const;
type Scheme = (typeof SCHEMES)[number];
type Extra = Record<string, unknown>;

const groupTitle = (page: Page, name: string) => page.locator(".group-title").filter({ hasText: new RegExp(`^${name}$`) });
const editorBox = (page: Page) => page.getByRole("textbox", { name: "Writing editor", exact: true });

// ---------- borrowed helpers ----------

/** Seeds a storage value: written on the tab's first load, and later only where nothing is stored. */
function seed(page: Page, entries: Record<string, string>) {
  return page.addInitScript((all) => {
    // The old Blank is in the storage already, so the first load of the tab writes over it; a reload does not.
    for (const [k, v] of Object.entries(all)) if (localStorage.getItem(k) === null || !sessionStorage.getItem(`seeded ${k}`)) localStorage.setItem(k, v);
    for (const k of Object.keys(all)) sessionStorage.setItem(`seeded ${k}`, "1");
  }, entries);
}
/** tests/pj-pinned-band.spec.ts: a tree of folders, a subfolder and pins, written into browser preview storage; every project has one section of text. */
const ID = (n: number) => `dddd${String(n).padStart(4, "0")}-0000-4000-8000-00000000000${n}`;
const PROJECTS = [
  { n: 1, title: "Alpha", text: "Gulls over the water at dawn, and the boats going out.", d: "2026-11-03" },
  { n: 2, title: "Bravo", text: "A lantern hung from the gate all night; nobody came.", d: "2026-10-12" },
  { n: 3, title: "Charlie", text: "The orchard behind the quarry was empty that year.", d: "2026-09-21" },
  { n: 4, title: "Delta", text: "Rain again; the ladders stayed in the barn.", d: "2026-12-01" },
  { n: 5, title: "Essay one", text: "On lamps and ledgers, and who kept the books.", d: "2026-08-15" },
  { n: 6, title: "Essay two", text: "A second essay, shorter, about the harbour.", d: "2026-07-30" },
  { n: 7, title: "Novel", text: "Chapter one. The ferry was late, as it always was.", d: "2026-12-10" },
  { n: 8, title: "Short stories", text: "Seven small stories about salt and kelp.", d: "2026-06-02" },
  { n: 9, title: "Essay draft", text: "Notes toward a third essay, not yet begun.", d: "2026-05-20" },
];
const LIB = {
  version: 1,
  folders: [
    { id: "f-essays", name: "Essays", parent: null },
    { id: "f-fiction", name: "Fiction", parent: null },
    { id: "f-drafts", name: "Drafts", parent: "f-essays" },
  ],
  placement: { [ID(5)]: "f-essays", [ID(6)]: "f-essays", [ID(9)]: "f-drafts", [ID(7)]: "f-fiction", [ID(8)]: "f-fiction" },
  order: {},
  pins: [`p:${ID(1)}`, "f:f-fiction", `p:${ID(5)}`],
};
async function seedLibrary(page: Page, flat = false) {
  await page.goto("/");
  await page.evaluate(
    ({ projects, lib, ids }) => {
      for (const p of projects) {
        const id = ids[p.n];
        const at = `${p.d}T12:00:00.000Z`;
        const entry = {
          id: `${id.slice(0, 8)}-0000-4000-8000-000000000000`,
          kind: "section",
          title: "First section",
          content: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: p.text }] }] },
          text: p.text,
          updatedAt: at,
          origin: null,
        };
        localStorage.setItem(
          "folio.preview.project." + id,
          JSON.stringify({ id, title: p.title, createdAt: at, updatedAt: at, revision: 1, order: [entry.id], entries: [entry] }),
        );
      }
      localStorage.setItem("folio.preview.library", JSON.stringify(lib));
      localStorage.setItem("folio.workspace.library", JSON.stringify({ sort: "name" }));
    },
    {
      projects: flat ? PROJECTS.filter((p) => p.n <= 4) : PROJECTS,
      lib: flat ? { version: 1, folders: [], placement: {}, order: {} } : LIB,
      ids: Object.fromEntries(PROJECTS.map((p) => [p.n, ID(p.n)])),
    },
  );
  await page.reload();
  await expect(page.locator(".outline-row").first()).toBeVisible();
}

async function fromSidebar(page: Page, click: () => Promise<void>) {
  await showTuckedSidebar(page);
  await click();
  if (await putSidebarAway(page)) await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
}

/** A few short paragraphs typed into the open section (tests/ws-focus-split.spec.ts start). */
async function writeBody(page: Page) {
  const ed = editorBox(page);
  await ed.click();
  await page.keyboard.press("ControlOrMeta+a"); // replaces the sample sentence the project starts with
  const paras = [
    "The first paragraph of the opening section, long enough to wrap a little on the page and show how the lines sit.",
    "A second paragraph where the caret rests, with a few more words so the page does not look empty.",
    "The third paragraph carries on; it says that the lamps were lit before the ferry came in.",
    "And a fourth, short one.",
  ];
  for (let i = 0; i < paras.length; i++) {
    await page.keyboard.insertText(paras[i]);
    if (i < paras.length - 1) await page.keyboard.press("Enter");
  }
  await expect(page.getByText("Saved", { exact: true })).toBeVisible({ timeout: 10_000 });
}

// tests/ow-table-journal.spec.ts: a stored project whose table does not fit its grid, beside a recovery journal.
const para = (text: string) => ({ type: "paragraph", content: [{ type: "text", text }] });
const cell = (text: string) => ({ type: "tableCell", attrs: {}, content: [text ? para(text) : { type: "paragraph" }] });
const row = (...cells: unknown[]) => ({ type: "tableRow", content: cells });
const RAGGED = { type: "table", content: [row(cell("North"), cell("South")), row(cell("East"))] };
const COMPLETE = { type: "table", content: [row(cell("North"), cell("South")), row(cell("East"), cell(""))] };
async function seedStored(page: Page, revision: number, table: unknown): Promise<any> {
  return page.evaluate(
    ({ revision, blocks }) => {
      const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
      const p = JSON.parse(localStorage.getItem(key)!);
      const section = p.entries.find((e: { kind: string }) => e.kind === "section");
      section.content = { type: "doc", content: blocks };
      section.text = "Saved words.\nNorth South\nEast";
      p.revision = revision;
      localStorage.setItem(key, JSON.stringify(p));
      localStorage.setItem("personal-word.restoreTabs", "true");
      localStorage.setItem("folio.lastProject", p.id);
      return p;
    },
    { revision, blocks: [para("Saved words."), table] },
  );
}
async function seedJournal(page: Page, p: any, revision: number, table: unknown) {
  await page.evaluate(
    ({ p, revision, blocks }) => {
      const section = p.entries.find((e: any) => e.kind === "section");
      const changed = { ...section, content: { type: "doc", content: blocks }, text: "Unsaved words.\nNorth South\nEast" };
      const { entries, ...rest } = p;
      localStorage.setItem("folio.recovery." + p.id, JSON.stringify({ ...rest, revision, entryIds: entries.map((e: any) => e.id), journaled: [section.id] }));
      localStorage.setItem(`folio.recovery-entry.${p.id}.${section.id}`, JSON.stringify(changed));
    },
    { p, revision, blocks: [para("Unsaved words."), table] },
  );
}

/** Comment view with comments of every kind, the first one chosen (tests/helpers/commentFixtures.ts). */
async function commentsPage(page: Page) {
  await seedComments(page);
  await showComments(page);
  await page.locator(".comment-rail button").first().click();
}

/** tests/my-columns-shots.spec.ts pick. */
async function pickColumnMenu(page: Page, label: string) {
  const menu = page.getByRole("menu", { name: "Columns" });
  const rows = await menu.locator('[role="menuitem"], [role="menuitemcheckbox"]').allTextContents();
  const index = rows.findIndex((text) => text.trim() === label);
  if (index < 0) throw new Error(`Column menu item not found: ${label}`);
  await menu.press("Home");
  for (let i = 0; i < index; i++) await menu.press("ArrowDown");
  await menu.press("Enter");
}

const researchRis = { name: "references.ris", mimeType: "application/x-research-info-systems", buffer: Buffer.from("TY  - JOUR\nTI  - RIS study\nAU  - Lovelace, Ada\nPY  - 2024\nER  -\n") };

// ---------- the scenes ----------

type Scene = {
  name: string;
  item: string;
  sizes: [number, number][];
  /** Looks and palette this scene is photographed in (by name, for the manifest). */
  look?: string;
  run: (page: Page) => Promise<Extra | void>;
};

const WIDE: [number, number] = [2560, 1415];
const M: [number, number] = [1240, 840];
const N: [number, number] = [850, 600];

const SCENES: Scene[] = [
  // 24: folders, a subfolder, three pinned things and the pinned band.
  { name: "projects-folders-pins", item: "24", sizes: [N, M, WIDE], run: async (p) => { await seedLibrary(p); } },
  // 25: the Sort menu on that tree (tests/pj-sort-menu.spec.ts openSortMenu).
  {
    name: "projects-sort-menu",
    item: "25",
    sizes: [M],
    run: async (p) => {
      await seedLibrary(p);
      await p.getByRole("button", { name: "Sort projects" }).click();
      await expect(p.getByRole("menu", { name: "Sort projects" })).toBeVisible();
    },
  },
  // 26: right-click menu on a project row.
  {
    name: "projects-row-menu",
    item: "26",
    sizes: [M],
    run: async (p) => {
      await seedLibrary(p);
      await p.locator(".project-row").filter({ hasText: "Bravo" }).first().click({ button: "right" });
      await expect(p.getByRole("menuitem", { name: "Open", exact: true })).toBeVisible();
    },
  },
  // 27: the Start-new-project panel in the Default look (the "new-project-menu" surface).
  { name: "projects-new-project-menu", item: "27", sizes: [M], run: async (p) => SURFACES.find((s) => s.name === "new-project-menu")!.run(p) },
  // 28: "Add column" dialog (tests/my-columns-shots.spec.ts).
  {
    name: "projects-add-column",
    item: "28",
    sizes: [M],
    run: async (p) => {
      await seedLibrary(p);
      await p.locator(".outline-heading.col-name").getByRole("button", { name: "Name", exact: true }).click({ button: "right" });
      await pickColumnMenu(p, "Add column…");
      const dialog = p.getByRole("dialog", { name: "Add column" });
      await expect(dialog).toBeVisible();
      await dialog.getByRole("textbox", { name: "Column name" }).fill("Status");
    },
  },
  // 29: the project peek (Space on a project row; tests/my-projects-extras.spec.ts).
  {
    name: "projects-peek",
    item: "29",
    sizes: [M],
    run: async (p) => {
      await seedLibrary(p);
      await p.locator(".project-row").filter({ hasText: "Bravo" }).first().locator(".outline-open").focus();
      await p.keyboard.press("Space");
      await expect(p.getByRole("dialog", { name: "Peek at Bravo" })).toBeVisible();
    },
  },
  // 30: "Needs attention" for a damaged recovery journal (tests/housekeeping.spec.ts).
  {
    name: "projects-needs-attention",
    item: "30",
    sizes: [M],
    run: async (p) => {
      await seedLibrary(p, true);
      await p.evaluate(() => localStorage.setItem("folio.recovery.corrupt-key", "{not json"));
      await p.reload();
      await expect(p.getByRole("region", { name: "Needs attention" })).toContainText("Damaged recovery journal");
    },
  },
  // 31: "Two copies of this project disagree" (tests/housekeeping.spec.ts).
  {
    name: "dialog-two-copies",
    item: "31",
    sizes: [M],
    run: async (p) => {
      await p.addInitScript(() => localStorage.setItem("personal-word.restoreTabs", "true"));
      await create(p, "Conflict");
      await p.evaluate(() => {
        const id = localStorage.getItem("folio.lastProject");
        const proj = JSON.parse(localStorage.getItem("folio.preview.project." + id)!);
        proj.entries[0].content = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Journal copy wins." }] }] };
        proj.entries[0].text = "Journal copy wins.";
        localStorage.setItem("folio.recovery." + id, JSON.stringify(proj));
      });
      await p.reload();
      await expect(p.getByRole("dialog")).toContainText("Two copies of this project disagree.");
    },
  },
  // 32: "The recovery journal for this project is damaged" (tests/ow-table-journal.spec.ts, healthy-journals test).
  {
    name: "dialog-journal-damaged",
    item: "32",
    sizes: [M],
    run: async (p) => {
      await create(p, "Journal damaged");
      const stored = await seedStored(p, 6, COMPLETE);
      await seedJournal(p, stored, 7, RAGGED);
      await p.reload();
      await expect(p.getByRole("dialog")).toContainText("The recovery journal for this project is damaged.");
    },
  },
  // 33: the notice after a damaged table is repaired.
  {
    name: "notice-table-repaired",
    item: "33",
    sizes: [M],
    run: async (p) => {
      await create(p, "Table repaired");
      const stored = await seedStored(p, 5, RAGGED);
      await seedJournal(p, stored, 4, COMPLETE);
      await p.reload();
      await expect(p.locator(".notice")).toContainText("Repaired a table in");
    },
  },
  // 34: Comments beside the page (35 and 36, the empty Comments page and the Note dialog, are gone).
  { name: "comments-with-items", item: "34", sizes: [M], run: (p) => commentsPage(p) },
  // 37, 38: Fragments panel with two fragments (the "fragments-panel" surface, then one more).
  { name: "fragments-two", item: "37", sizes: [M], run: (p) => fragmentsTwo(p) },
  { name: "fragments-narrow", item: "38", sizes: [N], run: (p) => fragmentsTwo(p) },
  // 39: Snapshots and history list; 40: the Recovery history slider; 41: the Snapshot name dialog.
  {
    name: "history-snapshots-list",
    item: "39",
    sizes: [M],
    run: async (p) => {
      await create(p, "Gallery project");
      const stored = await seedStored(p, 5, RAGGED);
      await seedJournal(p, stored, 4, COMPLETE);
      await p.reload();
      await expect(p.locator(".notice")).toContainText("Repaired a table in");
      for (const name of ["Chapter one done", "Before the rewrite"]) {
        await p.getByRole("button", { name: "Snapshot", exact: true }).click();
        await p.getByLabel("Snapshot name").fill(name);
        await p.getByRole("button", { name: "Save", exact: true }).click();
        await expect(p.getByRole("dialog")).toHaveCount(0);
      }
      await fromSidebar(p, () => p.getByRole("button", { name: "Snapshots & history", exact: true }).click());
      await expect(p.locator(".versions")).toContainText("Before repairing a table");
      // Notices wait in line: close each one until none is left.
      const notice = p.locator(".notice");
      await expect(async () => {
        if (await notice.count()) await notice.getByRole("button", { name: "Dismiss notification" }).click({ timeout: 1000 });
        await expect(notice).toHaveCount(0, { timeout: 300 });
      }).toPass();
    },
  },
  {
    name: "history-recovery-slider",
    item: "40",
    sizes: [M],
    run: async (p) => {
      await create(p, "Gallery project");
      const editor = editorBox(p);
      for (const text of ["First draft words", "Second draft words", "Third draft words"]) {
        await editor.fill(text);
        await expect(p.locator(".save-status")).toHaveText("Saved", { timeout: 10_000 });
      }
      await fromSidebar(p, () => p.getByRole("button", { name: "Snapshots & history", exact: true }).click());
      await p.locator(".versions").getByRole("button", { name: "Recovery history" }).click();
      const slider = p.getByRole("slider", { name: "Slide through your automatic saves" });
      await expect(slider).toBeVisible();
      await slider.focus();
      await slider.press("ArrowLeft");
      await expect(p.getByLabel("Read-only saved state")).toContainText("First draft words");
      await p.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    },
  },
  {
    name: "history-snapshot-name-dialog",
    item: "41",
    sizes: [M],
    run: async (p) => {
      await create(p, "Gallery project");
      await p.getByRole("button", { name: "Snapshot", exact: true }).click();
      await expect(p.getByLabel("Snapshot name")).toBeFocused();
      await p.getByLabel("Snapshot name").fill("Before the rewrite");
    },
  },
  // 42, 43: the editor in Continuous view and in Focus mode.
  {
    name: "editor-continuous",
    item: "42",
    sizes: [M],
    run: async (p) => {
      await openProjectWithEntry(p, "Gallery project");
      await writeBody(p);
      await setPageView(p, false);
      await p.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    },
  },
  {
    name: "editor-focus-mode",
    item: "43",
    sizes: [M],
    run: async (p) => {
      await openProjectWithEntry(p, "Gallery project");
      await writeBody(p);
      await p.keyboard.press(chordOf("focusMode"));
      await expect(p.locator(".writer .focus-dim").first()).toBeAttached();
      await p.mouse.move(M[0] - 20, M[1] - 20);
    },
  },
  // 44: three dialogs of the Research panel.
  {
    name: "dialog-import-sources",
    item: "44",
    sizes: [M],
    run: async (p) => {
      await openProjectWithEntry(p, "Gallery project");
      await showTuckedSidebar(p);
      await groupTitle(p, "Research").click();
      await expect(p.locator(".research-panel")).toBeVisible();
      await p.getByLabel("Zotero CSL JSON file, BibTeX, RIS or EndNote file").setInputFiles(researchRis);
      await expect(p.getByRole("dialog", { name: "Import research sources" })).toBeVisible();
    },
  },
  {
    name: "dialog-capture-quote",
    item: "44",
    sizes: [M],
    run: async (p) => {
      await openProjectWithEntry(p, "Gallery project");
      await showTuckedSidebar(p);
      await groupTitle(p, "Research").click();
      await expect(p.locator(".research-panel")).toBeVisible();
      await p.getByRole("button", { name: "Enter manually" }).click();
      await p.getByLabel("Authors", { exact: true }).fill("Marguerite Halloway");
      await p.getByLabel("Title", { exact: true }).fill("Lamps and Ledgers");
      await p.getByRole("button", { name: "Capture quote" }).click();
      await expect(p.getByRole("dialog", { name: "Capture quote" })).toBeVisible();
    },
  },
  {
    name: "dialog-check-citations",
    item: "44",
    sizes: [M],
    run: async (p) => {
      await create(p, "Gallery project");
      await groupTitle(p, "Research").click();
      await expect(p.locator(".research-panel")).toBeVisible();
      await p.getByRole("button", { name: "Enter manually" }).click();
      await p.getByRole("button", { name: "Cite here" }).click();
      await p.getByRole("button", { name: "Enter manually" }).click();
      await p.getByRole("button", { name: "Cite here" }).click();
      await showTuckedSidebar(p);
      await groupTitle(p, "Manuscript").click();
      await p.getByRole("button", { name: "Export", exact: true }).click();
      await p.getByRole("menuitem", { name: "PDF", exact: true }).click();
      await expect(p.getByRole("dialog", { name: "Check citations before export" })).toBeVisible();
    },
  },
  // 45: twelve screens of the old layout gallery (tests/helpers/galleryStates.ts SURFACES), run as they are.
  ...[
    "heading-context-menu",
    "entry-context-menu",
    "popover-zoom",
    "popover-paragraph-style",
    "popover-font",
    "popover-line-spacing",
    "popover-prose-check",
    "popover-table-controls",
    "more-formatting-narrow",
    "command-palette",
    "name-dialog",
    "floating-sidebar",
  ].map(
    (name): Scene => ({
      name: `gallery-${name}`,
      item: "45",
      // The old gallery ran at 1440 x 900: at 1240 the formatting bar tucks Line spacing and Prose check into "More",
      // and the floating sidebar needs margins. So the popovers, the table controls and the floating sidebar are taken at 1440 x 900.
      sizes: [name === "more-formatting-narrow" ? [1000, 900] : /^(popover-|floating)/.test(name) ? [1440, 900] : M],
      run: async (p) => {
        await SURFACES.find((s) => s.name === name)!.run(p);
      },
    }),
  ),
  // 46: one look (or the Color palette) on each of six new scenes.
  {
    name: "look-night-scroll-on",
    item: "46",
    look: "night",
    sizes: [M],
    run: async (p) => {
      await seed(p, lookSettings("night"));
      await seedSections(p, { count: 6, scroll: true, customHeader: true });
      await expect(p.locator(".section-scroll")).toBeVisible();
      // Go to the middle of the list so the boundary between two sections is in the picture (one section is a whole page tall).
      await p.locator(".sidebar .entry-main").filter({ hasText: /^Section 3/ }).click();
      await p.waitForTimeout(600);
    },
  },
  {
    name: "look-highcontrast-projects-folders",
    item: "46",
    look: "high-contrast",
    sizes: [M],
    run: async (p) => {
      await seed(p, lookSettings("high-contrast"));
      await seedLibrary(p);
    },
  },
  {
    name: "look-highcontrast-settings-page",
    item: "46",
    look: "high-contrast",
    sizes: [M],
    run: async (p) => {
      await seed(p, lookSettings("high-contrast"));
      await seedSections(p, { count: 3 });
      await openSettings(p, "Writing");
      await p.mouse.move(0, 0);
    },
  },
  {
    name: "look-sepia-research-top",
    item: "46",
    look: "sepia",
    sizes: [M],
    run: async (p) => {
      await seed(p, lookSettings("sepia"));
      await openProjectWithEntry(p, "Gallery project");
      await showTuckedSidebar(p);
      await groupTitle(p, "Research").click();
      await expect(p.locator(".research-panel")).toBeVisible();
      await importSources(p, 5);
    },
  },
  {
    name: "look-paper-comments",
    item: "46",
    look: "paper",
    sizes: [M],
    run: async (p) => {
      await seed(p, lookSettings("paper"));
      await commentsPage(p);
    },
  },
  {
    name: "look-color-projects-folders",
    item: "46",
    look: "color-palette",
    sizes: [M],
    run: async (p) => {
      await seed(p, COLOR_PALETTE);
      await seedLibrary(p);
      await expect(p.locator("html")).toHaveAttribute("data-palette", "color");
    },
  },
];

/** The "fragments-panel" surface of galleryStates.ts, then a second fragment (tests/housekeeping.spec.ts: New fragment, Title, Save). */
async function fragmentsTwo(page: Page): Promise<Extra> {
  await SURFACES.find((s) => s.name === "fragments-panel")!.run(page);
  await showTuckedSidebar(page);
  await page.getByRole("button", { name: "New fragment" }).click();
  await page.getByLabel("Title", { exact: true }).fill("Loose idea");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await fromSidebar(page, () => groupTitle(page, "Fragments").click());
  await expect(page.locator(".fragment-library")).toBeVisible();
  // The "Moved to Fragments." notice would still be fading in the picture: close it by its X.
  const notice = page.locator(".notice");
  if (await notice.count()) {
    await notice.getByRole("button").last().click();
    await expect(notice).toHaveCount(0);
  }
  return { fragments: 2 };
}

// ---------- readiness ----------

const SURFACE_BOXES = ".topbar, .sidebar-shell, .writer, .editor-paper, .research-aside, .split-pane, .format-bar, .project-settings, .manuscript-read, .library, .citation-card, .popover, [role=region][aria-label='Search results'], [role=dialog], [role=menu], .feature-panel, .outline, .section-scroll";

// ---------- the test ----------

type Record_ = {
  scene: string;
  item: string;
  size: string;
  scheme: Scheme;
  file: string;
  status: "taken" | "failed";
  error?: string;
  look?: string;
  setup?: unknown;
};

test.describe("Picture library B (items 24 to 46)", () => {
  test.skip(!process.env.W07_BASELINE, "picture library: run with W07_BASELINE=1");
  test.use({ reducedMotion: "reduce" });

  test("the 82 pictures of items 24 to 46 and their manifest", async ({ browser }, testInfo: TestInfo) => {
    test.setTimeout(90 * 60_000);
    const baseURL = testInfo.project.use.baseURL!;
    const manifest: Record<string, Record_> = {};
    const failures: string[] = [];

    const only = process.env.W07_ONLY ? new RegExp(process.env.W07_ONLY) : null;
    for (const scene of SCENES) {
      for (const scheme of SCHEMES) {
        for (const [w, h] of scene.sizes) {
          const key = `${scene.name}-${w}x${h}-${scheme}`;
          if (only && !only.test(key)) continue;
          const file = `${key}.png`;
          const context = await browser.newContext({ baseURL, viewport: { width: w, height: h }, colorScheme: scheme, reducedMotion: "reduce" });
          await atPictureDay(context);
          const page = await context.newPage();
          // Every wait is bounded, so one stuck scene fails by name instead of holding the run.
          page.setDefaultTimeout(20_000);
          try {
            const extra = (await scene.run(page)) ?? {};
            await ready(page, SURFACE_BOXES);
            await page.screenshot({ path: testInfo.outputPath(file) });
            manifest[key] = {
              scene: scene.name,
              item: scene.item,
              size: `${w}x${h}`,
              scheme,
              file,
              status: "taken",
              ...(scene.look ? { look: scene.look } : {}),
              setup: { viewport: { width: w, height: h }, scheme, reducedMotion: "reduce", fixture: `tests/w07-library-b.spec.ts scene "${scene.name}" (GAPS.md item ${scene.item})`, ...extra },
            };
          } catch (error) {
            const message = String((error as Error).message ?? error).split("\n").slice(0, 4).join(" | ");
            manifest[key] = { scene: scene.name, item: scene.item, size: `${w}x${h}`, scheme, file, status: "failed", error: message };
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
    if (!only) expect(Object.keys(manifest)).toHaveLength(82);
    expect(failures).toEqual([]);
  });
});
