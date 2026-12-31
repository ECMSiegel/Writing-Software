// The windows the line-up check opens besides the look surfaces (tests/look-surfaces) and the gallery states
// (tests/helpers/galleryStates.ts). `OPENED_BY` says which state opens the windows of each source file: a new file with a
// window in it fails tests/line-up.spec.ts until it is listed, with a state or with the reason why it has none.
import { expect, type Page } from "@playwright/test";
import { textPdf } from "../../src/research/pdf/testPdfs";
import { create, setPageView } from "../pages-helpers";
import { openCard } from "../helpers/citationCard";
import { png, insertImage } from "../helpers/docImages";
import { addSource, projectWithPdf, region, seedQuotations } from "../helpers/pdf";
import { FIVE, PAGES, checkButton, pdfsTab, quoteRows } from "../helpers/quoteCheck";
import { runFromPalette } from "../helpers/documentSetup";
import { insertFootnote, start, withSource } from "../helpers/research";
import { openList, openSettings } from "../helpers/settings";
import { insertAction } from "../helpers/toolbarMenus";

export type State = { name: string; run(page: Page): Promise<void>; from?: number };

const projects = (page: Page) => page.getByRole("button", { name: "Projects", exact: true }).click();
const editor = (page: Page) => page.getByRole("textbox", { name: "Writing editor", exact: true }).first();
/** A project named "Line", then the Projects page. */
const listed = async (page: Page) => { await create(page, "Line"); await projects(page); await expect(page.locator(".project-row").first()).toBeVisible(); };
/** Every folded part of Settings unfolded, so that all its rows are looked at. */
const unfold = async (page: Page) => { const shut = page.locator('.settings-panel h3 button[aria-expanded="false"]'); while (await shut.count()) await shut.first().click(); };
const row = (page: Page) => page.locator(".project-row > button").first();

export const STATES: State[] = [
  ...["General", "Appearance", "Writing", "Shortcuts", "Goals", "Storage"].map((tab): State => ({
    name: `settings ${tab}`,
    run: async (page) => { await create(page, "Line"); await openSettings(page, tab); await unfold(page); },
  })),
  {
    name: "settings changed, Reset showing",
    run: async (page) => {
      await create(page, "Line");
      const dialog = await openSettings(page, "Appearance");
      await dialog.getByRole("button", { name: "Color", exact: true }).first().click();
      await unfold(page);
    },
  },
  { name: "settings, a long list", run: async (page) => { await create(page, "Line"); await openSettings(page, "Writing"); await openList(page, "toolbar.order"); } },
  { name: "settings from Projects", run: async (page) => { await listed(page); await openSettings(page); } },
  {
    name: "settings, reset everything",
    run: async (page) => { await create(page, "Line"); await openSettings(page, "General"); await unfold(page); await page.getByRole("button", { name: /^Reset everything to defaults/ }).click(); await expect(page.getByRole("dialog")).toHaveCount(2); },
  },
  {
    name: "recently deleted",
    run: async (page) => {
      await listed(page);
      await page.getByRole("button", { name: "Delete project Line" }).click();
      await page.getByRole("button", { name: /Recently deleted \(1\)/ }).click();
      await expect(page.getByRole("dialog", { name: "Recently deleted" })).toBeVisible();
    },
  },
  {
    name: "what's new",
    run: async (page) => {
      await create(page, "Line");
      await page.evaluate(() => localStorage.removeItem("personal-word.lastSeenVersion"));
      await page.reload();
      await expect(page.getByRole("dialog", { name: /what's new/i })).toBeVisible();
    },
  },
  { name: "project row menu", run: async (page) => { await listed(page); await row(page).click({ button: "right" }); await expect(page.getByRole("menu")).toBeVisible(); } },
  { name: "sort menu", run: async (page) => { await listed(page); await page.getByRole("button", { name: "Sort projects", exact: true }).click(); await expect(page.getByRole("menu")).toBeVisible(); } },
  { name: "project peek", run: async (page) => { await listed(page); await row(page).focus(); await page.keyboard.press("Space"); await expect(page.getByRole("dialog", { name: "Peek at Line" })).toBeVisible(); } },
  {
    name: "add column",
    run: async (page) => {
      await listed(page);
      await page.locator(".outline-heading.col-name").getByRole("button", { name: "Name", exact: true }).click({ button: "right" });
      await page.getByRole("menuitem", { name: /^Add column/ }).click();
      await expect(page.getByRole("dialog", { name: "Add column" })).toBeVisible();
    },
  },
  {
    name: "search in Projects",
    run: async (page) => {
      await create(page, "Line");
      await editor(page).fill("A harbour in the morning.");
      await expect(page.getByText("Saved", { exact: true })).toBeVisible();
      await projects(page);
      await page.getByRole("button", { name: "Search projects" }).click();
      await page.getByLabel("Filter projects by title").fill("harbour");
      await expect(page.getByRole("region", { name: "In the text" })).toBeVisible();
    },
  },
  {
    name: "find and replace",
    run: async (page) => { await create(page, "Line"); await editor(page).fill("One word and one more."); await runFromPalette(page, "Find and replace"); await expect(page.locator(".find-bar")).toBeVisible(); await page.locator(".find-bar input").first().fill("one"); },
  },
  { name: "replace in project", run: async (page) => { await create(page, "Line"); await runFromPalette(page, "Replace in project"); await expect(page.getByRole("dialog", { name: "Replace in project" })).toBeVisible(); } },
  { name: "storage health", run: async (page) => { await create(page, "Line"); await page.locator(".save-status").click(); await expect(page.getByRole("dialog", { name: "Storage health" })).toBeVisible(); } },
  {
    name: "table menu",
    run: async (page) => { await create(page, "Line"); await insertAction(page, "Insert table"); await page.locator(".ProseMirror td, .ProseMirror th").first().click({ button: "right" }); await expect(page.getByRole("menu")).toBeVisible(); },
  },
  {
    name: "picture words",
    run: async (page) => {
      await create(page, "Line");
      const bytes = await png(page, "#336699", 200, 120);
      const chooser = page.waitForEvent("filechooser");
      await insertAction(page, "Insert image");
      await (await chooser).setFiles({ name: "a.png", mimeType: "image/png", buffer: bytes });
      await expect(page.getByRole("dialog", { name: "Image alternative text" })).toBeVisible();
    },
  },
  { name: "picture chosen", run: async (page) => { await create(page, "Line"); await insertImage(page, "a.png", await png(page, "#336699", 200, 120), "A square"); await page.locator("figure.doc-image img").first().click(); } },
  { name: "citation card", from: 1520, run: async (page) => { const size = page.viewportSize()!; await openCard(page, "Line", size.width, size.height); } },
  { name: "capture quote", run: async (page) => { await withSource(page, "Line", false); await page.getByRole("button", { name: "Capture quote" }).first().click(); await expect(page.getByRole("dialog", { name: "Capture quote" })).toBeVisible(); } },
  {
    name: "import sources",
    run: async (page) => { await start(page, "Line"); await page.getByLabel(/Zotero CSL JSON file/).setInputFiles("tests/fixtures/sample.bib"); await expect(page.getByRole("dialog", { name: "Import sources" })).toBeVisible(); },
  },
  { name: "research notes", run: async (page) => { await withSource(page, "Line", false); await insertFootnote(page); await page.locator('.research-tabs [data-tab="notes"]').click(); } },
  { name: "research, APA", run: async (page) => { await withSource(page, "Line", true); } },
  {
    name: "note peek", from: 1520,
    run: async (page) => {
      await withSource(page, "Line", false);
      await insertFootnote(page);
      await page.getByRole("button", { name: "Close research" }).click();
      await page.locator(".ProseMirror .footnote-marker, .ProseMirror [data-footnote-id]").first().hover();
      await expect(page.locator(".note-peek")).toBeVisible();
    },
  },
  {
    name: "PDF beside",
    run: async (page) => { await (await projectWithPdf(page, "Line", "line.pdf", await textPdf([["One page."], ["Another page."]]))).click(); await expect(region(page, "line.pdf")).toBeVisible(); },
  },
  {
    name: "quotation check",
    run: async (page) => { await create(page, "Line"); await addSource(page, "A book", "Smith", "smith.pdf", await textPdf(PAGES)); await seedQuotations(page, "Line", FIVE); await pdfsTab(page).click(); await checkButton(page).click(); await expect(quoteRows(page).first()).toBeVisible(); },
  },
  { name: "without Page view", run: async (page) => { await create(page, "Line"); await setPageView(page, false); } },
];

/** Which state opens the windows of each source file. `none:` and a reason where no state here can. */
export const OPENED_BY: Record<string, string> = {
  "src/app/FragmentAside.tsx": "fragments-panel",
  "src/app/HealthPopover.tsx": "storage health",
  "src/app/ProjectDialogs.tsx": "name-dialog",
  "src/app/ResearchAside.tsx": "research-source",
  "src/app/overlays/MenuBridge.tsx": "none: the box is in the Mac app only, where the menu bar opens it",
  "src/app/overlays/RestoreBackup.tsx": "none: it needs the Mac app's backups",
  "src/app/overlays/WebNotices.tsx": "none: it is in the web version only (tests-web)",
  "src/app/overlays/WebPrint.tsx": "none: it is in the web version only (tests-web)",
  "src/app/overlays/WhatsNew.tsx": "what's new",
  "src/app/overlays/replaceInProject.tsx": "replace in project",
  "src/carry/BringBackDialog.tsx": "none: it is in the web version only (tests-web)",
  "src/comments/CommentLayer.tsx": "comment-card",
  "src/comments/SingleCard.tsx": "comment-single",
  "src/components/CommandPalette.tsx": "command-palette",
  "src/components/ContextMenu.tsx": "heading-context-menu",
  "src/components/Dropdown.tsx": "popover-font",
  "src/components/Notice.tsx": "notice",
  "src/components/ProjectLibrary.tsx": "new-project-menu",
  "src/components/ProjectSidebar.tsx": "entry-context-menu",
  "src/editor/FindBar.tsx": "find and replace",
  "src/editor/FormatBar.tsx": "editor-sidebar",
  "src/editor/TableContextMenu.tsx": "table menu",
  "src/editor/ToolbarControls.tsx": "popover-line-spacing",
  "src/export/ExportMenu.tsx": "export-menu",
  "src/export/PdfPreviewWindow.tsx": "export-preview",
  "src/export/preview/PdfThumbs.tsx": "export-preview",
  "src/history/HistoryPanel.tsx": "page-slide pages history",
  "src/import/ImportPreview.tsx": "import-preview",
  "src/library/Peek.tsx": "project peek",
  "src/library/PropertyEditor.tsx": "add column",
  "src/library/SortMenu.tsx": "sort menu",
  "src/library/Trash.tsx": "recently deleted",
  "src/research/CaptureQuote.tsx": "capture quote",
  "src/research/CitationCard.tsx": "citation card",
  "src/research/CitationCheckPanel.tsx": "citation-check-rows",
  "src/research/CslImportPreview.tsx": "import sources",
  "src/research/pdf/PdfToolbar.tsx": "pdf-brightness",
  "src/settings/DriveSettings.tsx": "none: it is in the web version only (tests-web)",
  "src/settings/ListPopover.tsx": "settings, a long list",
  "src/settings/ResetBlock.tsx": "settings, reset everything",
  "src/settings/SettingsDialog.tsx": "settings General",
  "src/settings/WebStorageBlock.tsx": "none: it is in the web version only (tests-web)",
  "src/setup/DocumentSetupPanel.tsx": "Document setup",
  "src/toolbar/AltTextBox.tsx": "picture words",
  "src/toolbar/ToolbarMenu.tsx": "Toolbar Insert menu open",
  "src/web/pressToSave.tsx": "none: only the web version on an iPad's Home Screen opens it (tests-web/touch-T4.spec.ts)",
};
