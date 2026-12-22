import { test, expect, type Page, type TestInfo } from "@playwright/test";
import { readFileSync } from "node:fs";
import { openProjectWithEntry } from "./layout-helpers";
import { settle } from "./helpers/galleryStates";
import { setPageView, create } from "./pages-helpers";
import { openSettings, showTuckedSidebar } from "./helpers/settings";
import { seedSections } from "./helpers/sectionScroll";
import { textPdf } from "../src/research/pdf/testPdfs";

// Writing Software 0.7.0, picture library, writer A: GAPS.md items 1 to 23 (docs/agent-work/2026-12-19-picture-library/GAPS.md).
// Only runs with W07_BASELINE=1 (the other runs skip the case):
//   W07_BASELINE=1 PLAYWRIGHT_PREVIEW=1 npx playwright test tests/w07-library-a.spec.ts --trace off --output <folder>
// W07_ONLY=<regex on the picture name> takes only the matching pictures (for trials; the count check then follows the filter).
// Writes into this test's own output folder: <scene>-<w>x<h>-<scheme>.png (78) and an id-free manifest.json.
// Every picture gets its own browser context (colour scheme set at creation), so no setting is inherited. Isolated browser storage only.
//
// Item -> scene names (pictures):
//  1 scroll-on-six (1240x840, 2560x1415, 850x600)          2 scroll-on-second-pane (1240x840)
//  3 settings-scroll-row-off, settings-scroll-row-on       4 split-focus-mode        5 split-same-titles
//  6 tucked-sidebar (850x600, 900x700), tucked-sidebar-research (1240x840)
//  7 recently-deleted, recently-deleted-asking             8 settings-general, -appearance, -appearance-color, -shortcuts, -goals, -storage
//  9 read-continuous   10 read-long (1240x840, 2560x1415)  11 read-font-menu
// 12 bibliography-page (1240x840, 2560x1415)  13 bibliography-continuous  14 bibliography-empty
// 15 research-top-sources  16 research-notes  17 research-folder  18 research-pdfs-check
// 19 pdf-damaged  20 pdf-highlight  21 saved-popover (1240x840, 850x600)  22 export-popover (same)  23 whats-new (same)
// Everything else is 1240x840. All pictures light and dark.
// LEFT OUT (cannot be reached without a product change): nothing.

const SCHEMES = ["light", "dark"] as const;
type Scheme = (typeof SCHEMES)[number];
const WIDE: [number, number] = [2560, 1415];
const STD: [number, number] = [1240, 840];
const NARROW: [number, number] = [850, 600];

const editorBox = (page: Page) => page.getByRole("textbox", { name: "Writing editor", exact: true });
const groupTitle = (page: Page, name: string) => page.locator(".group-title").filter({ hasText: new RegExp(`^${name}$`) });
const sbRow = (page: Page, title: string) => page.locator(".sidebar .entry-main").filter({ hasText: new RegExp("^" + title + "$") });

/** The sidebar may be revealed over a narrow window; put it away again and drop focus from its edge button. */
async function leaveSidebar(page: Page) {
  const overlay = page.locator(".sidebar-shell.is-overlay.is-revealed");
  if ((await overlay.count()) > 0) {
    const size = page.viewportSize()!;
    await page.mouse.move(size.width - 8, size.height / 2);
    await expect
      .poll(async () => {
        if ((await overlay.count()) > 0) await page.keyboard.press("Escape");
        return overlay.count();
      })
      .toBe(0);
  }
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  const size = page.viewportSize()!;
  await page.mouse.move(size.width - 8, size.height - 8);
}

async function openResearch(page: Page) {
  await showTuckedSidebar(page);
  await groupTitle(page, "Research").click();
  await expect(page.locator(".research-panel")).toBeVisible();
}

/** tests/fp-research-rail.spec.ts importSources: sources through the CSL JSON import. */
async function importSources(page: Page, count: number) {
  const items = Array.from({ length: count }, (_, i) => ({
    id: `s${i}`,
    type: "book",
    title: `Source number ${i + 1}`,
    author: [{ family: `Author${i + 1}`, given: "A." }],
    publisher: "Press",
    "publisher-place": "Place",
    issued: { "date-parts": [[2000 + (i % 20)]] },
  }));
  await page.getByRole("button", { name: "Import file", exact: true }).click();
  await page.locator('input[aria-label^="Zotero"]').setInputFiles({
    name: "many.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(items)),
  });
  await page.getByRole("button", { name: "Add sources" }).click();
  await expect(page.locator("[data-research-row]")).toHaveCount(count);
  await expect(page.getByText("Selected sources added.")).toHaveCount(0, { timeout: 20_000 });
}

// ---------- Read and Bibliography (tests/rd-controls.spec.ts) ----------

const WORDS = ["alpha", "beta", "gamma", "delta", "evidence", "measure", "page", "ledger"];
const long = (seed: number) => `P${seed} ` + Array.from({ length: 60 + (seed % 7) * 9 }, (_, j) => WORDS[(seed + j) % 8]).join(" ") + ".";

/** Sections of long paragraphs and twelve sources, written into the stored project, then reloaded. */
async function seedReadable(page: Page, sections: number, perSection: number, scope: "all" | "cited" = "all") {
  await page.evaluate(
    ({ texts, sections, perSection, scope }) => {
      const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
      const p = JSON.parse(localStorage.getItem(key)!);
      const base = p.entries.find((e: { kind: string }) => e.kind === "section");
      const names = ["Opening", "Middle", "Ending", "Aftermath", "Harbour", "Orchard", "Quarry", "Meadow", "Tidal", "Lantern", "Ledger", "Coda"];
      p.entries = Array.from({ length: sections }, (_, s) => {
        const paragraphs = Array.from({ length: perSection }, (_, i) => texts[(s * perSection + i) % texts.length]);
        return {
          ...base,
          id: crypto.randomUUID(),
          title: names[s % names.length] + (s >= names.length ? ` ${s}` : ""),
          content: { type: "doc", content: paragraphs.map((t) => ({ type: "paragraph", content: [{ type: "text", text: t }] })) },
          text: paragraphs.join("\n"),
        };
      });
      p.order = p.entries.map((e: { id: string }) => e.id);
      p.documentSettings = { ...(p.documentSettings ?? {}), bibliographyScope: scope };
      p.research = {
        sources: Array.from({ length: 12 }, (_, i) => ({
              id: "s" + i,
              kind: "book",
              title: `Lamps and Ledgers volume ${i + 1}`,
              authors: [`Marguerite Halloway${String.fromCharCode(65 + i)}`],
              publisher: "Harbor Street Press",
          year: String(1950 + i),
        })),
        notes: [],
        footnotes: [],
        autoShortNotes: true,
      };
      localStorage.setItem(key, JSON.stringify(p));
      localStorage.setItem("folio.lastProject", p.id);
      localStorage.setItem("personal-word.restoreTabs", "true");
      localStorage.setItem("personal-word.prose-check", "false");
    },
    { texts: Array.from({ length: 40 }, (_, i) => long(i)), sections, perSection, scope },
  );
  await page.reload();
}

async function fromSidebar(page: Page, click: () => Promise<void>) {
  await showTuckedSidebar(page);
  await click();
  await leaveSidebar(page);
}
const openRead = (page: Page) => fromSidebar(page, () => page.getByRole("button", { name: "Read manuscript", exact: true }).click());
const openBibliography = (page: Page) =>
  fromSidebar(page, () =>
    page
      .locator(`.sidebar-group[data-group="research"] .entry-row`)
      .filter({ has: page.locator(".entry-main").filter({ hasText: "Bibliography" }) })
      .first()
      .locator(".entry-main")
      .click(),
  );

async function readScene(page: Page, opts: { sections: number; perSection: number; pageView?: boolean; fontMenu?: boolean }) {
  await create(page, "Gallery project");
  await seedReadable(page, opts.sections, opts.perSection);
  await openRead(page);
  const read = page.locator(".manuscript-read");
  await expect(read.locator(".page-sheet").first()).toBeVisible();
  if (opts.pageView === false) {
    await read.getByRole("checkbox", { name: "Page view" }).uncheck();
    await expect(read.locator(".page-sheet")).toHaveCount(0);
  }
  if (opts.fontMenu) {
    await read.getByRole("toolbar", { name: "Reading display" }).getByRole("button", { name: "Font" }).click();
    await expect(page.getByRole("listbox", { name: "Font", exact: true })).toBeVisible();
  }
}

async function bibliographyScene(page: Page, opts: { sources: boolean; pageView?: boolean }) {
  await create(page, "Gallery project");
  await seedReadable(page, 3, 6, opts.sources ? "all" : "cited");
  await openBibliography(page);
  const bib = page.getByRole("region", { name: "Bibliography" });
  await expect(bib).toBeVisible();
  if (opts.sources) await expect(bib.locator(".page-sheet").first()).toBeVisible();
  if (opts.pageView === false) {
    await bib.getByRole("checkbox", { name: "Page view" }).uncheck();
    await expect(bib.locator(".page-sheet")).toHaveCount(0);
  }
}

// ---------- scenes for the scrolling view and the split ----------

const SCROLL_KEY = "writing.scrollThroughSections";

/** tests/ws-focus-split.spec.ts chordOf: an action's default chord, read from its definition. */
function chordOf(id: string): string {
  const defs = readFileSync("src/actions/defs/view.ts", "utf8");
  const m = new RegExp(`id: "${id}",[\\s\\S]*?defaultChord: \\{ ([^}]*)\\}`).exec(defs)!;
  const key = /key: "([^"]+)"/.exec(m[1])![1];
  const mods = [/meta: true/.test(m[1]) && "ControlOrMeta", /alt: true/.test(m[1]) && "Alt", /shift: true/.test(m[1]) && "Shift"].filter(Boolean);
  return [...mods, key.length === 1 ? key.toUpperCase() : key].join("+");
}

async function addNamedSection(page: Page, title: string) {
  await showTuckedSidebar(page);
  await page.getByRole("button", { name: "New section", exact: true }).click();
  await page.getByLabel("Title", { exact: true }).fill(title);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
}

/** A new Blank project called `title`; no text typed. */
async function blankProject(page: Page, title: string) {
  await page.addInitScript(() => localStorage.setItem("personal-word.restoreTabs", "true"));
  await page.goto("/");
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill(title);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(editorBox(page)).toBeVisible();
}

// tests/ws-pane-titles.spec.ts
const START =
  "The committee's report on the future of public housing in the northern districts of the city, with notes on funding, staffing and the long wait for a first reply: ";

// ---------- PDF scenes (tests/pd-damaged.spec.ts, pv-highlights.spec.ts) ----------

async function projectWithPdf(page: Page, title: string, fileName: string, bytes: Uint8Array) {
  await page.goto("/");
  await create(page, title);
  await openResearch(page);
  await page.getByRole("button", { name: "Enter manually" }).click();
  await page.getByLabel("Title", { exact: true }).fill("A local source");
  await page.getByLabel("Authors", { exact: true }).fill("Ada Example");
  await page.getByLabel("Year", { exact: true }).fill("2026");
  const source = page.locator(".source-item").filter({ hasText: "A local source" });
  await source.locator('.source-pdf-field input[type="file"]').setInputFiles({ name: fileName, mimeType: "application/pdf", buffer: Buffer.from(bytes) });
  await source.locator("details.source-more").evaluate((el) => {
    (el as HTMLDetailsElement).open = true;
  });
  await expect(source.getByText(fileName, { exact: true })).toBeVisible();
  return source.getByRole("button", { name: "Open beside" });
}

const DAMAGED = new Uint8Array(Buffer.from("%PDF-1.7\nthis is not a real pdf, only garbage bytes \u0000\u0001\u0002 xref trailer"));
const LINE = "The interpretation of historical documents matters.";
const HL_PAGES = [
  ["Chapter one", LINE, "A third line of the first page."],
  ["Second page", "Nothing is highlighted on this page."],
];

// ---------- Research PDFs tab, Check quotations (tests/pv-quote-check.spec.ts) ----------

const SENTENCE = "The archive is open to all scholars who ask.";
const QUOTE_PAGES = [["Opening page of the book."], [SENTENCE, "A second line of the second page."], ["Closing page of the book."]];
const QUOTE_ITEMS = [
  { quote: SENTENCE, locator: "2" },
  { quote: "The archive is open to some scholars who ask.", locator: "2" },
  { quote: SENTENCE, locator: "12" },
  { quote: "A sentence that appears nowhere in the book at all.", locator: "2" },
  { plain: "The archive was open to everyone.", locator: "2" },
];

async function quoteCheckScene(page: Page) {
  await page.goto("/");
  await create(page, "Quote rows");
  await openResearch(page);
  await page.getByRole("button", { name: "Enter manually" }).click();
  await page.getByLabel("Title", { exact: true }).last().fill("Smith book");
  await page.getByLabel("Authors", { exact: true }).last().fill("Smith");
  await page.getByLabel("Year", { exact: true }).last().fill("2026");
  const source = page.locator(".source-item").filter({ hasText: "Smith book" });
  await source.locator('.source-pdf-field input[type="file"]').setInputFiles({ name: "smith.pdf", mimeType: "application/pdf", buffer: Buffer.from(await textPdf(QUOTE_PAGES)) });
  await expect(source.getByText("smith.pdf", { exact: true })).toBeAttached();
  await expect
    .poll(async () => {
      const raw = await page.evaluate(() => {
        const key = Object.keys(localStorage).find((name) => name.startsWith("folio.preview.project."));
        return key ? localStorage.getItem(key) : null;
      });
      const sources: { pdf?: unknown }[] = JSON.parse(raw ?? "{}").research?.sources ?? [];
      return sources.length === 1 && sources.every((s) => s.pdf);
    })
    .toBe(true);
  await page.reload();
  await expect(page.getByText("Quote rows").first()).toBeVisible();
  await page.evaluate((items) => {
    const key = Object.keys(localStorage).find((name) => name.startsWith("folio.preview.project."))!;
    const project = JSON.parse(localStorage.getItem(key)!);
    const sources = project.research.sources as { id: string }[];
    const footnotes: unknown[] = [];
    const paragraphs = items.map((item, i) => {
      const id = `fn-${i + 1}`;
      footnotes.push({ id, text: "", sourceId: sources[0].id, locator: item.locator, form: "auto" });
      const text = item.quote !== undefined ? `He wrote “${item.quote}”` : item.plain!;
      return { type: "paragraph", content: [{ type: "text", text }, { type: "footnoteReference", attrs: { id } }] };
    });
    const section = project.entries.find((e: { kind: string }) => e.kind === "section");
    section.content = { type: "doc", content: paragraphs };
    project.research.footnotes = footnotes;
    localStorage.setItem(key, JSON.stringify(project));
  }, QUOTE_ITEMS as { quote?: string; plain?: string; locator: string }[]);
  await page.reload();
  await page.getByText("Quote rows").first().click();
  await expect(editorBox(page)).toBeVisible();
  await showTuckedSidebar(page);
  await groupTitle(page, "Research").click();
  await expect(page.locator(".research-panel")).toBeVisible();
  await page.getByRole("navigation", { name: "Research sections" }).getByRole("button", { name: "PDFs", exact: true }).click();
  await page.getByRole("button", { name: "Check quotations", exact: true }).click();
  await expect(page.locator("[data-quote-row]")).toHaveCount(4);
  await leaveSidebar(page);
}

// ---------- the scenes ----------

type Scene = {
  name: string;
  item: number;
  sizes: [number, number][];
  what: string;
  run: (page: Page, w: number, h: number) => Promise<void>;
};

const SCENES: Scene[] = [
  // 1
  {
    name: "scroll-on-six",
    item: 1,
    sizes: [STD, WIDE, NARROW],
    what: "Scroll through sections on: six sections, a custom header (Part Two) on the second half, the caret in Section 3",
    run: async (page) => {
      await seedSections(page, { count: 6, scroll: true, customHeader: true });
      const ed = page.getByRole("textbox", { name: "Writing editor, Section 3", exact: true });
      await ed.scrollIntoViewIfNeeded();
      // Put the top of Section 3's page at the top of the view (its end of Section 2 above it just out of sight), then click its first line.
      await page.evaluate(() => {
        const sc = document.querySelector(".writer-scroll")!;
        const el = document.querySelectorAll(".section-slot")[2];
        sc.scrollTop = el.getBoundingClientRect().top - sc.getBoundingClientRect().top + sc.scrollTop - 40;
      });
      await ed.locator("p").first().click();
      await expect(page.locator("header.topbar .breadcrumb")).toContainText("Section 3");
    },
  },
  // 2
  {
    name: "scroll-on-second-pane",
    item: 2,
    sizes: [STD],
    what: "Scroll through sections on, then Section 4 opened beside Section 2 (scrolling paused)",
    run: async (page) => {
      await seedSections(page, { count: 6, scroll: true });
      await sbRow(page, "Section 4").click({ modifiers: ["ControlOrMeta"] });
      await expect(page.locator(".split-pane")).toHaveCount(2);
      await page.mouse.move(600, 400);
    },
  },
  // 3
  {
    name: "settings-scroll-row-off",
    item: 3,
    sizes: [STD],
    what: "Settings > Writing > Page, the Scroll through sections row unticked",
    run: async (page) => {
      await seedSections(page, { count: 3 });
      const dialog = await openSettings(page, "Writing");
      const row = dialog.getByRole("tabpanel").locator(`[data-setting="${SCROLL_KEY}"]`);
      await row.scrollIntoViewIfNeeded();
      await dialog.getByRole("tabpanel").locator("h2", { hasText: /^Page$/ }).scrollIntoViewIfNeeded();
      await expect(row).toBeVisible();
      await expect(row.getByRole("checkbox")).not.toBeChecked();
      await page.mouse.move(0, 0);
    },
  },
  {
    name: "settings-scroll-row-on",
    item: 3,
    sizes: [STD],
    what: "Settings > Writing > Page, the Scroll through sections row ticked",
    run: async (page) => {
      await seedSections(page, { count: 3 });
      const dialog = await openSettings(page, "Writing");
      const row = dialog.getByRole("tabpanel").locator(`[data-setting="${SCROLL_KEY}"]`);
      await row.scrollIntoViewIfNeeded();
      await dialog.getByRole("tabpanel").locator("h2", { hasText: /^Page$/ }).scrollIntoViewIfNeeded();
      await row.getByRole("checkbox").check();
      await expect(row.getByRole("checkbox")).toBeChecked();
      await page.mouse.move(0, 0);
    },
  },
  // 4
  {
    name: "split-focus-mode",
    item: 4,
    sizes: [STD],
    what: "Two writing panes with Focus mode on (the shared formatting bar hidden)",
    run: async (page) => {
      await blankProject(page, "Focus split");
      await editorBox(page).click();
      await page.keyboard.insertText("The first paragraph of the opening section, long enough to wrap a little on the page.");
      await page.keyboard.press("Enter");
      await page.keyboard.insertText("A second paragraph where the caret rests.");
      await addNamedSection(page, "Two");
      await sbRow(page, "Opening").click();
      await sbRow(page, "Two").click({ modifiers: ["ControlOrMeta"] });
      await expect(page.locator(".split-pane")).toHaveCount(2);
      await editorBox(page).first().click();
      await page.keyboard.press("ControlOrMeta+End");
      await page.keyboard.press(chordOf("focusMode"));
      await expect(page.locator(".writer .focus-dim").first()).toBeAttached();
      await page.mouse.move(900, 600);
    },
  },
  // 5
  {
    name: "split-same-titles",
    item: 5,
    sizes: [STD],
    what: "Two panes whose titles begin the same (housing / transport): each keeps its telling-apart tail",
    run: async (page) => {
      await blankProject(page, "Pane titles two");
      for (const t of [START + "housing", START + "transport"]) await addNamedSection(page, t);
      await page.locator(".sidebar .entry-main").filter({ hasText: START + "housing" }).click();
      await page.locator(".sidebar .entry-main").filter({ hasText: START + "transport" }).click({ modifiers: ["ControlOrMeta"] });
      await expect(page.locator(".split-pane")).toHaveCount(2);
      await expect(page.locator(".split-pane-title-tail")).toHaveText(["housing", "transport"]);
      await page.mouse.move(600, 600);
    },
  },
  // 6
  {
    name: "tucked-sidebar",
    item: 6,
    sizes: [NARROW, [900, 700]],
    what: "Narrow window: the sidebar tucked away, its edge strip showing",
    run: async (page) => {
      await openProjectWithEntry(page, "Gallery project");
      await expect(page.locator(".sidebar-shell")).toHaveClass(/is-overlay/);
      await expect(page.locator(".sidebar-shell.is-revealed")).toHaveCount(0);
      await leaveSidebar(page);
      await expect(page.getByRole("button", { name: "Show sidebar" })).toBeVisible();
    },
  },
  {
    name: "tucked-sidebar-research",
    item: 6,
    sizes: [STD],
    what: "1240 x 840 with Research open: the sidebar tucked, its edge strip showing",
    run: async (page) => {
      await openProjectWithEntry(page, "Gallery project");
      await groupTitle(page, "Research").click();
      await expect(page.locator(".research-panel")).toBeVisible();
      await expect(page.locator(".sidebar-shell")).toHaveClass(/is-overlay/);
      await leaveSidebar(page);
      await expect(page.locator(".sidebar-shell.is-revealed")).toHaveCount(0);
      await expect(page.getByRole("button", { name: "Show sidebar" })).toBeVisible();
    },
  },
  // 7
  ...(["recently-deleted", "recently-deleted-asking"] as const).map(
    (name): Scene => ({
      name,
      item: 7,
      sizes: [STD],
      what: name === "recently-deleted" ? "Recently deleted dialog with two deleted projects" : "Recently deleted dialog asking 'Delete now?' on the first row",
      run: async (page) => {
        await create(page, "Harbour notes");
        await editorBox(page).fill("The harbour at dusk.");
        await expect(page.getByText("Saved", { exact: true })).toBeVisible();
        for (const title of ["Other work", "Third draft"]) {
          await page.getByRole("button", { name: "Projects", exact: true }).click();
          await page.getByRole("button", { name: "Start new project" }).click();
          await page.getByRole("button", { name: "Blank", exact: true }).click();
          await page.getByLabel("Project title").fill(title);
          await page.getByRole("button", { name: "Save", exact: true }).click();
          await expect(page.getByText("Saved", { exact: true })).toBeVisible();
        }
        await page.getByRole("button", { name: "Projects", exact: true }).click();
        for (const title of ["Other work", "Third draft"]) {
          await page.locator(".project-row").filter({ has: page.getByRole("button", { name: title, exact: true }) }).click({ button: "right" });
          await page.getByRole("menuitem", { name: "Move to Recently deleted", exact: true }).click();
        }
        // The 'Moved to Recently deleted / Undo' notice goes by itself; wait for it so it is not in the picture.
        await expect(page.getByText("Moved to Recently deleted")).toHaveCount(0, { timeout: 18_000 });
        await page.getByRole("button", { name: /Recently deleted \(2\)/ }).click();
        const dialog = page.getByRole("dialog", { name: "Recently deleted" });
        await expect(dialog).toBeVisible();
        if (name === "recently-deleted-asking") {
          const row = dialog.locator(".trash-item:not(.trash-head)").first();
          await dialog.getByRole("button", { name: "Delete now", exact: true }).first().click();
          await expect(row).toContainText("Mac's Trash?");
        }
        await page.mouse.move(5, 5);
      },
    }),
  ),
  // 8
  ...(
    [
      ["settings-general", "General", false],
      ["settings-appearance", "Appearance", false],
      ["settings-appearance-color", "Appearance", true],
      ["settings-shortcuts", "Shortcuts", false],
      ["settings-goals", "Goals", false],
      ["settings-storage", "Storage", false],
    ] as const
  ).map(
    ([name, tab, color]): Scene => ({
      name,
      item: 8,
      sizes: [STD],
      what: `Settings on the ${tab} tab${color ? " with the Color palette chosen" : ""}`,
      run: async (page) => {
        await openProjectWithEntry(page, "Gallery project");
        const dialog = await openSettings(page, tab);
        await expect(dialog.getByRole("tab", { name: tab, exact: true })).toHaveAttribute("aria-selected", "true");
        if (color) {
          await dialog.getByRole("radio", { name: "Color", exact: true }).or(dialog.getByRole("button", { name: "Color", exact: true })).first().click();
          await expect(page.locator("html")).toHaveAttribute("data-palette", "color");
        }
        await page.mouse.move(0, 0);
      },
    }),
  ),
  // 9 to 11
  {
    name: "read-continuous",
    item: 9,
    sizes: [STD],
    what: "Read with Page view off (continuous), three long sections",
    run: (page) => readScene(page, { sections: 3, perSection: 9, pageView: false }),
  },
  {
    name: "read-long",
    item: 10,
    sizes: [STD, WIDE],
    what: "Read of a long project (twelve sections, Page view): controls row and a section rail with many marks",
    run: (page) => readScene(page, { sections: 12, perSection: 6 }),
  },
  {
    name: "read-font-menu",
    item: 11,
    sizes: [STD],
    what: "Read with the Font menu open",
    run: (page) => readScene(page, { sections: 3, perSection: 9, fontMenu: true }),
  },
  // 12 to 14
  {
    name: "bibliography-page",
    item: 12,
    sizes: [STD, WIDE],
    what: "Bibliography page, Page view on, twelve sources",
    run: (page) => bibliographyScene(page, { sources: true }),
  },
  {
    name: "bibliography-continuous",
    item: 13,
    sizes: [STD],
    what: "Bibliography with Page view off",
    run: (page) => bibliographyScene(page, { sources: true, pageView: false }),
  },
  {
    name: "bibliography-empty",
    item: 14,
    sizes: [STD],
    what: "Bibliography with sources in the project but none cited (scope: cited): the hint line",
    run: (page) => bibliographyScene(page, { sources: false }),
  },
  // 15 to 18
  {
    name: "research-top-sources",
    item: 15,
    sizes: [STD],
    what: "Research panel at its top: fixed title, tabs and close, Sources tab, eight sources",
    run: async (page) => {
      await openProjectWithEntry(page, "Gallery project");
      await openResearch(page);
      await importSources(page, 8);
      await page.evaluate(() => {
        for (const el of Array.from(document.querySelectorAll<HTMLElement>(".research-aside, .research-panel, .research-panel *"))) el.scrollTop = 0;
      });
      await leaveSidebar(page);
    },
  },
  {
    name: "research-notes",
    item: 16,
    sizes: [STD],
    what: "Research Notes tab with two notes",
    run: async (page) => {
      await openProjectWithEntry(page, "Gallery project");
      await openResearch(page);
      await importSources(page, 3);
      const panel = page.locator(".research-panel");
      await panel.getByRole("navigation", { name: "Research sections" }).getByRole("button", { name: "Notes", exact: true }).click();
      for (let i = 0; i < 2; i++) {
        await panel.getByRole("button", { name: "Add note", exact: true }).click();
        await panel.locator(".note-item textarea").nth(i).fill(`Note number ${i + 1}: a line of thought to keep.`);
      }
      await expect(panel.locator(".note-item")).toHaveCount(2);
      await leaveSidebar(page);
    },
  },
  {
    name: "research-folder",
    item: 17,
    sizes: [STD],
    what: "Research 'From this folder' tab with two sibling projects, each with one source",
    run: async (page) => {
      await openProjectWithEntry(page, "Folder host");
      await openResearch(page);
      await page.evaluate(() => {
        const prefix = "folio.preview.project.";
        const key = Object.keys(localStorage).find((k) => k.startsWith(prefix))!;
        const host = JSON.parse(localStorage.getItem(key)!);
        localStorage.setItem("folio.lastProject", host.id);
        localStorage.setItem("personal-word.restoreTabs", "true");
        const source = { kind: "book", authors: ["Writer, Ada"], year: "2020" };
        const clone = (id: string, title: string, src: object) =>
          localStorage.setItem(prefix + id, JSON.stringify({ ...host, id, title, research: { ...(host.research ?? {}), sources: [src] } }));
        clone("sib-one", "Project Alpha", { ...source, id: "src-one", title: "Alpha book", authors: ["Alphonse, Anna"], year: "2011" });
        clone("sib-two", "Project Beta", { ...source, id: "src-two", title: "Beta book", authors: ["Bettelheim, Bo"], year: "2022" });
      });
      await page.reload();
      await expect(editorBox(page)).toBeVisible();
      if (!(await page.locator(".research-panel").isVisible())) await groupTitle(page, "Research").click();
      await expect(page.locator(".research-panel")).toBeVisible();
      await page.getByRole("button", { name: "From this folder", exact: true }).click();
      const panel = page.locator(".research-panel");
      await expect(panel.getByText("Loading sources…")).toHaveCount(0);
      await expect(panel.getByRole("button", { name: "Add to this project" })).toHaveCount(2);
      await leaveSidebar(page);
    },
  },
  {
    name: "research-pdfs-check",
    item: 18,
    sizes: [STD],
    what: "Research PDFs tab after Check quotations: four rows (exact, close, wrong page, not found) and one skipped paraphrase",
    run: quoteCheckScene,
  },
  // 19, 20
  {
    name: "pdf-damaged",
    item: 19,
    sizes: [STD],
    what: "PDF pane for a damaged file: the 'text tools are off' line",
    run: async (page) => {
      const open = await projectWithPdf(page, "Damaged file", "damaged.pdf", DAMAGED);
      await open.click();
      await expect(page.locator(".pdf-pane-loading")).toHaveText("This PDF could not be read, so its text tools are off. The file may be damaged.", { timeout: 15_000 });
      await leaveSidebar(page);
    },
  },
  {
    name: "pdf-highlight",
    item: 20,
    sizes: [STD],
    what: "PDF pane with one highlight made on page 1; the Highlight and Remove highlight buttons",
    run: async (page) => {
      const open = await projectWithPdf(page, "Highlight basics", "marks.pdf", await textPdf(HL_PAGES));
      await open.click();
      const lineSpan = page.locator(".textLayer span").filter({ hasText: LINE }).first();
      await expect(lineSpan).toBeAttached();
      await lineSpan.click({ clickCount: 3 });
      const toolbar = page.getByRole("navigation", { name: "PDF controls" });
      await expect(toolbar.getByRole("button", { name: "Highlight", exact: true })).toBeEnabled();
      await toolbar.getByRole("button", { name: "Highlight", exact: true }).click();
      await expect(page.locator("[data-highlight-id]")).toHaveCount(1);
      await leaveSidebar(page);
    },
  },
  // 21 to 23
  {
    name: "saved-popover",
    item: 21,
    sizes: [STD, NARROW],
    what: "The Saved popover (Storage health) open",
    run: async (page) => {
      await openProjectWithEntry(page, "Gallery project");
      await page.locator(".save-status").click();
      await expect(page.getByRole("dialog", { name: "Storage health" })).toBeVisible();
    },
  },
  {
    name: "export-popover",
    item: 22,
    sizes: [STD, NARROW],
    what: "The Export menu open",
    run: async (page) => {
      await openProjectWithEntry(page, "Gallery project");
      await page.locator(".topbar").getByRole("button", { name: "Export", exact: true }).click();
      await expect(page.getByRole("menu", { name: "Export" })).toBeVisible();
    },
  },
  {
    name: "whats-new",
    item: 23,
    sizes: [STD, NARROW],
    what: "The What's new dialog over an existing project",
    run: async (page) => {
      await create(page, "Gallery project");
      await page.evaluate(() => localStorage.removeItem("personal-word.lastSeenVersion"));
      await page.reload();
      await expect(page.getByRole("dialog", { name: /what's new/i })).toBeVisible();
    },
  },
];

// ---------- readiness and observations (as tests/w07-baseline.spec.ts) ----------

async function ready(page: Page) {
  await page.evaluate(() => document.fonts.ready);
  await page.waitForFunction(() => Array.from(document.images).every((img) => img.complete));
  if (await page.locator(".pdf-page").count()) {
    await page.waitForFunction(() => {
      const draws = document.querySelectorAll(".pdf-page-draw canvas");
      return draws.length > 0 && Array.from(draws).every((c) => (c as HTMLCanvasElement).width > 0);
    });
  }
  await settle(page);
  await page.waitForFunction(
    () =>
      new Promise<boolean>((resolve) => {
        const key = () =>
          Array.from(document.querySelectorAll(".topbar, .sidebar-shell, .writer, .editor-paper, .research-aside, .split-pane, .format-bar, .project-settings, .manuscript-read, [role=dialog]"))
            .map((el) => {
              const r = el.getBoundingClientRect();
              return [r.x, r.y, r.width, r.height].map(Math.round).join(",");
            })
            .join("|");
        const a = key();
        requestAnimationFrame(() => requestAnimationFrame(() => resolve(a === key())));
      }),
    undefined,
    { timeout: 10_000 },
  );
}

async function observationsOf(page: Page) {
  return page.evaluate(() => {
    const shell = document.querySelector(".sidebar-shell");
    return {
      sidebarTucked: !!shell?.classList.contains("is-overlay") && !shell.classList.contains("is-revealed"),
      sidebarRevealedOverlay: !!shell?.classList.contains("is-revealed"),
      splitPanes: document.querySelectorAll(".split-pane").length,
      openDialogs: Array.from(document.querySelectorAll("[role=dialog]")).map((d) => d.getAttribute("aria-label") ?? "").filter(Boolean),
      researchOpen: !!document.querySelector(".research-panel"),
      documentScrolls: { x: document.documentElement.scrollWidth > innerWidth + 1, y: document.documentElement.scrollHeight > innerHeight + 1 },
      palette: document.documentElement.getAttribute("data-palette"),
      colorScheme: matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light",
    };
  });
}

type Record_ = {
  scene: string;
  item: number;
  size: string;
  scheme: Scheme;
  file: string;
  status: "taken" | "failed";
  what: string;
  error?: string;
  setup?: unknown;
  observations?: unknown;
};

test.describe("Picture library A (items 1-23)", () => {
  test.skip(!process.env.W07_BASELINE, "picture library: run with W07_BASELINE=1");
  test.use({ reducedMotion: "reduce" });

  test("the 78 library pictures of items 1 to 23 and their manifest", async ({ browser }, testInfo: TestInfo) => {
    test.setTimeout(90 * 60_000);
    const baseURL = testInfo.project.use.baseURL!;
    const only = process.env.W07_ONLY ? new RegExp(process.env.W07_ONLY) : null;
    const manifest: Record<string, Record_> = {};
    const failures: string[] = [];

    const jobs: { scene: Scene; w: number; h: number; scheme: Scheme }[] = [];
    for (const scene of SCENES)
      for (const [w, h] of scene.sizes)
        for (const scheme of SCHEMES) if (!only || only.test(`${scene.name}-${w}x${h}-${scheme}`)) jobs.push({ scene, w, h, scheme });

    for (const { scene, w, h, scheme } of jobs) {
      const key = `${scene.name}-${w}x${h}-${scheme}`;
      const file = `${key}.png`;
      const context = await browser.newContext({ baseURL, viewport: { width: w, height: h }, colorScheme: scheme, reducedMotion: "reduce" });
      const page = await context.newPage();
      page.setDefaultTimeout(20_000);
      try {
        await scene.run(page, w, h);
        await ready(page);
        await page.screenshot({ path: testInfo.outputPath(file) });
        manifest[key] = {
          scene: scene.name,
          item: scene.item,
          size: `${w}x${h}`,
          scheme,
          file,
          status: "taken",
          what: scene.what,
          setup: { viewport: { width: w, height: h }, scheme, reducedMotion: "reduce", fixture: `tests/w07-library-a.spec.ts scene "${scene.name}" (GAPS.md item ${scene.item})` },
          observations: await observationsOf(page),
        };
      } catch (error) {
        const message = String((error as Error).message ?? error).split("\n").slice(0, 4).join(" | ");
        manifest[key] = { scene: scene.name, item: scene.item, size: `${w}x${h}`, scheme, file, status: "failed", what: scene.what, error: message };
        failures.push(`${key}: ${message}`);
      } finally {
        await context.close();
        console.log(`${key}: ${manifest[key]?.status}${manifest[key]?.error ? " -- " + manifest[key].error : ""}`);
      }
    }

    const { writeFileSync } = await import("node:fs");
    writeFileSync(testInfo.outputPath("manifest.json"), JSON.stringify(manifest, null, 2));
    expect(Object.keys(manifest)).toHaveLength(only ? jobs.length : 78);
    expect(failures).toEqual([]);
  });
});
