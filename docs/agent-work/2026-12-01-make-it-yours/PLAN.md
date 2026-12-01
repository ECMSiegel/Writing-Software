# PLAN -- Make it yours (basics, customisation and polish)
Date: 2026-12-01 | Architect: Claude Code / Fable 5.2 | Project: Project 13 - Word Processor | Status: APPROVED (owner, 2026-12-01: "The only change I want to make is that if reported code differs the task doesn't need to stop cold an opus reviewer can check it and coordinate the right way to move forward"; that change is Decision 18)

## Goal
Personal Word gains the word-processor basics it lacks and lets people make the look, toolbar, shortcuts, Settings and Projects page their own, while someone who never opens Settings sees the app working as it does today.

## Request
Owner, 2026-12-01, after picking from `docs/agent-work/2026-11-30-ux-ideation/IDEAS.md` (the owner's words are recorded there under "Owner's picks" and "Owner's decisions"): "write a plan for this ... a fable orchestrator, opus review, and work predominantly done by sonnet or haiku sub agents. If review fails twice, opus can take it up. It should maximize parallelism ... not ... a massive bloated codebase - it should be tight and organized work ... I still want the app to work for people who don't want to dig in deep to the settings. The settings panel should probably be switched from a scroll to a tab system ... take a full accounting of the UI fixes we have implemented in response to spacing and such being wrong and the bespoke rules vs formatting rules we set ... Don't post the plan to the board until I approve."
Shape, by the owner's answer: "Waves with dependancies in mind. Tasks that share code with the underlying important tasks wait, the important ones go, and the rest are ungated as possible. Maximize parallelism."
Button answers the same day: whole-manuscript scroll dropped; no new export formats; Trash hands projects to the Mac's Trash after 30 days; bottom sidebar rows reorder by drag and nothing else from that idea; your-own columns on the Projects page only; Settings tabs across the top; one hand test at the end; local commits per wave are fine; Undo covers deletes and layout changes; all the small written defects; the Mac's own spelling dictionary; recoloured variants of today's icon; of the "Mac manners" only Open Recent, the Dock list and window position; RIS and EndNote import plus the details a PDF carries in its own properties.

## Definition of done
Everything below is true in the rebuilt app with a fresh profile unless it says "after the user changes X".
- **Unchanged by default.** With no setting touched, nothing that exists today moves or changes: the existing toolbar groups keep their order, the sidebar rows, colours, fonts, spacing, page geometry, exports and launch behaviour are what they are at the base commit. New controls are additions beside them. (Guarded by `tests/my-defaults.spec.ts` and the export fixture comparison; no feature task edits either guard.)
- **Settings.** Settings is tabs across the top (General, Appearance, Writing, Page, Sidebar, Shortcuts, Goals, Storage), has a search box, shows whether each setting applies to every project or this one, and resets one setting or all. A setup can be saved to a file and loaded on another Mac. New projects can start from chosen defaults.
- **Actions.** Every action is in the command palette with its key, on the Projects page too. Every action's key can be changed. The Mac menu bar lists the actions under File, Edit, View, Insert, Format, Go, Window and Help, with Cmd+comma for Settings, Cmd+plus and Cmd+minus for zoom, and Print. The toolbar's groups can be reordered, hidden, or the bar switched off in favour of a small bar that appears on a selection.
- **Looks.** Four built-in looks beside the default (Paper, Sepia, Night, High contrast); accent colour of the user's choice or the Mac's; page and desk colour; interface text size and row density; caret, selection and current-line settings. A look, a template and a shortcut set can each be saved to a file and loaded.
- **Projects page.** The user's own columns (text, choice, date, tags) with sorting and filtering, column width and order by drag, relative or exact dates; Trash with Restore and Delete now, moving to the Mac's Trash after 30 days (changeable, or never); duplicate project; search inside every project; Space to peek; several rows selected at once.
- **Writing.** Find and replace in a section and across the project with hits highlighted; alignment buttons, justified text honoured in Word and PDF; highlighter and text colour; headings list for the open section and a table of contents in exports; page footer text, "page X of Y", roman numerals for front matter; four separate margins and six paper sizes; endnotes and per-section note numbering; merged cells and column widths in tables; image resize and captions; any installed font for the document and exports; line length in continuous view; one-click paragraph look and hyphenation; long footnotes continue onto the next PDF page; focus mode by paragraph or sentence with a dim slider; Prose check options that are remembered, plus word-frequency, repeated-phrase and sentence-length views; split a section at the cursor and merge with the next; duplicate a section; a third pane; several sidebar rows selected at once; bottom sidebar rows reordered by drag; smart quotes can be switched off.
- **Safety.** Deletes show a notice with Undo instead of a confirm dialog; Cmd+Z takes back ruler and page-setup changes; automatic backups to a chosen folder with a readable text copy; a health popover on the "Saved" mark; a time slider in History.
- **Research.** A saved copy of a cited web page; a citation check before export; RIS and EndNote import; a source's details read from a PDF's own properties; sources from the other projects in the same folder, copied in on use.
- **Mac.** "Check for updates" button with a "what changed" disclosure, a what's-new note once per version; Dock icon colour variants; Open Recent, recent projects on the Dock icon, window position remembered; links that open a project or section.
- **Small defects.** Each item listed in MY44 has a test that failed before and passes after.
- **Tidy code.** `src/App.tsx` and `src/Writer.tsx` each end smaller than at the base commit (3,492 and 2,385 lines); `src/settings/SettingsNav.tsx`, `src/editor/shortcuts.ts` and the duplicated paper-size lists are gone; `package.json` and `Cargo.toml` list no new packages; every number in `src/layoutBudget.json` is equal or lower and every new CSS file is in it at 0.
- **Checks.** `npx tsc -b` clean; unit, cargo and the full built-app browser suite pass; every UI task has an Opus review with light and dark screenshots; the app is rebuilt and not launched; the owner has a hand-test sheet. Status stays CLAIMED until the owner confirms.

## Non-goals
- Dropped by the owner: named styles (2.4), other citation styles (2.9), tracked changes (2.10), a second window (2.16), PDF in Hebrew, Arabic and Chinese (2.20), EPUB, RTF and ODT (2.21), select-to-quote and jump-to-passage in PDFs (8.1, 8.2), the outline table (7.2), the whole-manuscript scroll (7.1), sync (10.13), sidebar word counts, status dots, own header icons, add-ons other people write, signing and an Apple silicon build, a per-project spelling word list, Share, Services, Look Up and the Writing Tools switch, Windows and Linux.
- Left out by this plan, each stated in the summary to the owner: grouping rows by a column on the Projects page (sort and filter only); folding text under a heading (the list only); focus by line (paragraph and sentence only); parts-of-speech colouring; exporting a multi-selection; hyphenation in PDF (screen and Word only); alternate versions of a section and branches of a manuscript with compare and keep-one (duplicate a section or project only); real Shortcuts-app actions (links only, which Shortcuts can open); a table of contents inside the editor (exports and Read only).
- Word-by-word snapshot comparison (2.11): comparison already marks changed words inside matched paragraphs (`src/organization/revisionDiff.ts:45-136`, verified), although `docs/limitations.md:13` still describes it as by paragraph (reported). No feature task; MY60 corrects the document.
- No storage-key renames, no change to `library.json` version, no change to how projects are stored. No pushes. No native or screen-taking runs without the owner's word.

## Context
Labels: **verified** = opened by the architect on 2026-12-01; **reported** = read by a Haiku helper that day and not re-opened (treat as a claim: when the file differs, Decision 18 applies).
- Base: branch `main` at `90a0955`, no tracked changes; `HANDOFF.md` is ignored by git (`.gitignore:24`) (verified).
- `src/App.tsx` 3,492 lines, `src/Writer.tsx` 2,385, `src/components/ProjectSidebar.tsx` 1,313, `src/styles.css` 2,077 (verified). `HANDOFF.md:103` names these, `src/editor/editor.css`, `src/layoutBudget.json`, `tests/layout-invariants.spec.ts` and `docs/design-system.md` as shared files one task edits at a time (reported).
- **Settings today.** Rendered inside `App.tsx:2682-2719` as `div.project-settings`; sections General, Sidebar, Shortcuts, Goals, Export document, Templates; `src/settings/SettingsNav.tsx` is a scroll-spy and exports `scrollToSettingsSection` used at `App.tsx:2650`; the same content is a dialog on the Projects page (`ProjectLibrary.tsx:753-756`) (reported). Values live under `folio.workspace.appearance|sidebar|shortcuts|library|interfaceFont|ruler|side-ruler`, `personal-word.restoreTabs|focus-mode|prose-check|reader|splitRatio|asidePanelWidth|researchCollapsed|templates|tabs|views.<id>|split.<id>|goal-baseline.<id>`, and in `Project.documentSettings|pageLayout|goals|sidebarHidden|headerColours` (reported). Prose check rules are component state only (`Writer.tsx:328`, verified).
- **Actions today.** `ActionDef = {id,label,scope,default,readOnly?}` with 12 entries (`src/shortcuts/registry.ts:19-41`, verified); overrides in `folio.workspace.shortcuts` (`src/shortcuts/store.ts:5`); a second, fixed hint table in `src/editor/shortcuts.ts:5-21`; hard-coded hint text at `Writer.tsx:1174` and `:2084`; palette built at `App.tsx:2246-2279`, empty with no project (verified); `runAppAction` near `App.tsx:927-947`; global keydown `App.tsx:951-958` (reported). Toolbar: `TOOLBAR_ORDER`, `OVERFLOW_ORDER`, `ALWAYS_VISIBLE` at `Writer.tsx:127-161` (verified); group bodies are one inline switch at `Writer.tsx:1264-2099` with no dispatcher (reported). Context-menu items are built inline in each caller with `src/components/ContextMenu.tsx` (reported).
- **Looks today.** Colour tokens on `:root` at `styles.css:2-68`; dark blocks `70-104`; `data-palette="color"` blocks `109-171`; `applyAppearance` sets `data-theme`, `data-palette`, `data-tint-*` (`src/appearance.ts:98-112`, verified); no component hard-codes a colour (reported).
- **Projects page.** `src/components/ProjectLibrary.tsx` (toolbar 619-765), `src/library/Outline.tsx`, `outline.ts`, `columnMenu.ts`, `SortMenu.tsx`, `outlineDrag.ts`, `useLibraryDrag.ts`; columns `edited|words|sections|added` (`src/libraryPreferences.ts:8`); preferences under `folio.workspace.library` (reported). `LibraryState = {version:1, folders, placement, order, pins?}` (`src/library/folders.ts:9-16`, verified); `parseLibrary` rebuilds only known fields (reported). `Summary` = id, title, createdAt, updatedAt, wordCount?, sectionCount? (`src-tauri/src/store.rs:82-91`, verified).
- **Storage.** Deleting renames the folder to `<id>.deleted` and refuses if one exists (`store.rs:261-277`); listing skips non-UUID folder names (`:214`); nothing erases a project folder; after saves the app writes `project.json`, `manuscript.txt`, `fragments.txt` beside `project.sqlite3` (`:1090-1120`); loading runs `PRAGMA quick_check` and writes `previous-session.sqlite3` (`:331-344`); history keeps up to 2,000 states (`:20`, `:783-809`) (all verified). Backup import always makes a new project titled "(recovered)" (`App.tsx:1568-1582`, verified). Normal command list `src-tauri/src/lib.rs:290-318`, smoke list `:247-287` (reported). Only `tauri-plugin-dialog`; capabilities are `core:default`, `dialog:allow-save`, `core:window:allow-set-theme` (`src-tauri/capabilities/default.json`, verified). No Rust menu code. "Show path" only shows a notice (`App.tsx:2352`, verified); nothing opens a URL or folder.
- **Editor and exports.** Schema in `documentExtensions()` (`src/editor/extensions.ts:94-108`) shared by the writer, model validation (`src/model.ts:316`) and others; custom mark `textFormat` with `fontFamily`, `fontSize` (`src/editor/formatting.ts:3-27`); paragraph attributes include `textAlign`; tables in `src/editor/tables.ts` with spans fixed at 1; images in `src/editor/media.ts` already carry `width` and `height` (reported; `media.ts:69` verified). Rust allows listed node types and marks and checks no attributes except image fields, cell spans equal to 1 and equal row lengths (`store.rs:1175-1205`, `:1234-1248`, verified). Export model `Inline`/`Block` in `src/export/document.ts:26-74`; Word and PDF honour centre and right only; PDF errors: footnote too long `src/export/pdf.ts:474-476`, script shaping `:143-146`; two paper sizes listed in seven places; the screen margin (`Project.pageLayout.margin`, px) and the export margin (`documentSettings.marginInches`) are separate (reported).
- **Panes.** `Split = {left: string; right: PaneContent; focused: Side}` (`src/split.ts:3-7`, verified); two-pane assumptions listed by the helper at `App.tsx:275-291, 526-529, 1027-1043, 2087-2113`, `PaneFooter.tsx:15`, `split.ts:105-148` (reported).
- **Mutations and notices.** `mutate(change, edit?)` bumps the revision and saves (`App.tsx:576-584`, verified); notices are a string cleared after 6 s with no action button (`App.tsx:542-547`, verified; render near `:3413`); confirm dialogs at `App.tsx:1067, 1129, 1174, 1224, 1251`; safety snapshots at `:1139, 1079, 1234, 1268` (reported).
- **Research.** Types `src/research/types.ts:3-70`; lookups `src/research/lookup.ts`; page HTML is discarded (`lookup.ts:513`); `lookup_fetch` accepts any http(s) URL, 12 s, 3 MB (`src-tauri/src/lookup.rs`); CSL and BibTeX imports go through `parseCslJson` and the review screen `CslImportPreview.tsx`; dropped PDFs are attached as bytes only (`src/import/dropImport.ts:23`, verified) (rest reported).
- **Writing aids.** Focus dims non-active blocks with `.focus-dim { opacity: 0.35 }` (`src/editor/editor.css:9-12`); rules in `src/editor/proseCheck.ts` (long sentence = over 40 words, `:99`), worker `src/derived/prose.worker.ts` (reported).
- **Checks.** `npx tsc -b`; `npx vitest run <file>`; budget `npx vitest run src/layoutPrimitives.test.ts`; browser specs against the built app `PLAYWRIGHT_PREVIEW=1 PLAYWRIGHT_PORT=1420 npx playwright test <spec> --trace off --output <dir>` after `npm run build`; cargo `cargo test --locked --offline --manifest-path src-tauri/Cargo.toml --jobs 1 -- --test-threads=1`; serial lock `node_modules/.cache/personal-word-beta/serial-check.lock` for every build and Playwright run (`HANDOFF.md:106-113`, `docs/development.md:13-27`, reported). Known intermittents: `tests/drop-target.spec.ts:123`, `comments.spec.ts:36`, `research.spec.ts:176`, `split-view.spec.ts:155`, `writing-aids.spec.ts:21`, `hover-emphasis.spec.ts:99,430`, `footnotes.spec.ts:48,134` (reported).
- **Unknown.** Whether Tauri 2 delivers custom-scheme links through `RunEvent::Opened` without a plugin; whether the Dock menu can be set through the crates already locked; whether `docx` 9 writes endnotes; whether WebKit honours the `AccentColor` keyword; whether Vitest accepts `import.meta.glob` (it is a Vite feature and unused in `src` today). Each is a stop-and-ask in its task.

## Rules in force
- Preserve writing: keep `com.folio.writing`, `folio.*` keys and native event names; additive project fields must survive Rust saves, journals, snapshots, imports and exports; mutations are immutable with rising revisions through SaveQueue; a safety snapshot before any destructive edit; never delete user projects or recovery data; isolated test storage only -- `AGENTS.md` "Preserve writing".
- `library.json` stays version 1; an unreadable or unknown-version file is never written over; deleting a folder never deletes a project -- `AGENTS.md`.
- Read `docs/design-system.md` before any CSS. Spacing only through `src/components/layout.css`; `src/layoutBudget.json` only goes down -- `AGENTS.md`.
- Export formatting must not change silently -- `AGENTS.md`.
- New nodes or marks need the Rust allowlist and the shared import validation -- `AGENTS.md`.
- No package installs without asking; parallel agents have explicit file ownership; shared types and packages go through the integrating agent -- workspace and project `AGENTS.md`.
- Small fixes run only the specs they touch; the full browser suite runs once per batch at three workers; a test failing only there is re-run alone -- `AGENTS.md`.
- Never `git stash`, `checkout`, `reset`, `clean`, never `rm -rf`; never open the owner's real projects; no Claude credit line in commits -- `HANDOFF.md` Rules & traps, memory.
- UI work is approved only after an Opus review that looks at light and dark screenshots -- `docs/agent-work/2026-11-22-projects-outline/PLAN.md` rules, memory.
- Native runs need an unlocked visible screen and the owner's go; they come last -- `HANDOFF.md:109`.
- Changed by the owner on 2026-12-01 for this plan only: the workspace rule "if the plan and reality disagree, stop ... and ask" is replaced by Decision 18 (write it down, an Opus reviewer rules, work continues); stops that touch saved writing, owner-visible choices, packages or rule exceptions still go to the owner.
- Changed by the owner on 2026-12-01 and written into the rule files by MY01: the bottom sidebar rows may be reordered by drag; Settings is tabs; the Projects page has a Trash.

## Approach
Build five small shared lists first (settings, actions, looks, properties, native seams) and cut the three largest files along them, so that almost every feature after that is a new file that registers itself. Features that must edit a shared file queue in one of four chains (App, Writer, Sidebar, Projects page); everything else runs at once. Each wave ends with the full checks and a local commit made by the orchestrator.

Rejected: building each feature where it lands (every one would edit `App.tsx` or `Writer.tsx`, so nothing could run in parallel and both files would grow); a plugin system (other people's code beside the writing, parked by the owner); migrating settings to new storage keys (breaks the Preserve-writing rule for no gain); one giant Settings form (the owner asked for tabs and for defaults that need no visit).

### Decisions every task must follow
1. **Defaults equal today.** A new setting's default reproduces the base commit exactly. A task that cannot do that stops and asks.
2. **Settings list.** `src/settings/store.ts` exports:
   - `type Reach = "app" | "project"`; `type TabId = "general" | "appearance" | "writing" | "page" | "sidebar" | "shortcuts" | "goals" | "storage"`.
   - `type Control = {kind:"toggle"} | {kind:"choice"; options:{value:string; label:string}[]} | {kind:"number"; min:number; max:number; step:number; unit?:string} | {kind:"colour"} | {kind:"text"} | {kind:"custom"; render:(p:{value:unknown; set:(v:unknown)=>void})=>ReactNode}`.
   - `type SettingDef<T> = {id:string; reach:Reach; default:T; parse:(raw:unknown)=>T|undefined; label:string; tab:TabId; group:string; order?:number; keywords?:string[]; control:Control; legacy?:{key:string; read:(raw:string|null)=>T|undefined; write:(value:T, raw:string|null)=>string}; project?:{get:(p:Project)=>T|undefined; set:(p:Project, value:T)=>Project}}`.
   - `defineSetting<T>(def): SettingDef<T>`; `readSetting(def, project?)`; `writeSetting(def, value)`; `resetSetting(def)`; `useSetting(def): [T, (v:T)=>void]`; `allSettings(): SettingDef<unknown>[]`.
   - Storage: a setting that exists today keeps its key through `legacy` (app) or `project` accessors. A new app setting is stored in the JSON map `folio.workspace.settings` under its id. A new project setting is stored in `Project.settings?: Record<string, unknown>`.
   - Definitions live one feature per file in `src/settings/defs/*.ts` and are collected with `import.meta.glob("./defs/*.ts", {eager:true})` in `src/settings/registry.ts`. Nobody edits a central list.
3. **Actions list.** `src/actions/registry.ts` exports:
   - `type ActionDef = {id:string; label:string; group:"File"|"Edit"|"View"|"Insert"|"Format"|"Go"|"Window"|"Help"; order?:number; where:"app"|"editor"|"projects"; target?:"project"|"folder"|"section"|"fragment"|"header"|"source"; defaultChord?:Chord; fixedChord?:boolean; run:(ctx:AppContext, target?:{id:string})=>void|Promise<void>; enabled?:(ctx:AppContext)=>boolean; checked?:(ctx:AppContext)=>boolean}`.
   - `defineAction(def)`; `allActions()`; `runAction(id, ctx, target?)`; `chordFor(id)`; `hintFor(id)`; `actionsFor(target)`.
   - `src/actions/context.ts`: `type AppContext = {project:Project|null; activeEntryId:string|null; editor:Editor|null; onProjects:boolean; mutate:(change:(p:Project)=>Project, opts?:{label?:string; undo?:boolean})=>void; select:(entryId:string)=>void; go:(destination:string)=>void; openSettings:(tab?:TabId)=>void; notify:(text:string, action?:{label:string; run:()=>void})=>void; snapshot:(name:string)=>Promise<void>; refreshLibrary:()=>Promise<void>}` and `useAppContext()`.
   - Existing action ids, their keys and `folio.workspace.shortcuts` are kept. Definitions live in `src/actions/defs/*.ts`, collected the same way. Every surface (palette, shortcuts tab, menu bar, toolbar buttons, right-click menus via `actionsFor`) reads this list; no label or key is typed anywhere else.
4. **Slots.** `src/app/overlays.ts`: `defineOverlay({id:string; render:(ctx:AppContext)=>ReactNode})`, files in `src/app/overlays/*.tsx`, rendered once by `App.tsx`. Use it for dialogs, popovers and panels a feature adds; do not add state to `App.tsx` for them.
5. **Looks.** `src/looks/looks.ts`: `type LookToken` (the colour, type-size and row-size custom properties named in MY08); `type Look = {id:string; name:string; base:"auto"|"light"|"dark"; tokens:Partial<Record<LookToken,string>>}`; `BUILT_IN_LOOKS`; `applyLook(root, look)` sets inline custom properties after `applyAppearance`; the default look has no tokens. Custom looks are stored in `folio.workspace.looks`; the chosen one in setting `look.id`.
6. **Properties.** `library.json` gains optional `properties?: PropertyDef[]` and `values?: Record<string, Record<string, string | string[]>>` (project id, then property id). `type PropertyDef = {id:string; name:string; kind:"text"|"choice"|"date"|"tags"; options?:string[]}`. Version stays 1.
7. **Shared files.** A look, setup, shortcut set or template saved to disk is JSON `{format:"personal-word-look"|"-setup"|"-keys"|"-template", version:1, ...}` with extension `.pwlook`, `.pwsetup`, `.pwkeys`, `.pwtemplate`, written with the existing `export_file` command and read with a file input. Unknown formats or versions are refused with a notice; nothing is applied partly.
8. **Undo.** `src/undo/stack.ts` keeps the last 20 project changes made through `ctx.mutate(change, {label, undo:true})` as `{label, before:Project, at:number}`. `undoLast(ctx)` restores `before` with a new revision. Cmd+Z goes to whichever is newer, the editor's last transaction or the stack's last entry. A delete takes its safety snapshot as today and shows `notify("Deleted ...", {label:"Undo", run})`.
9. **Trash.** Deleting still renames to `<id>.deleted` and now writes `<id>.deleted/deleted-at.txt` (RFC 3339). A set-aside folder with no such file gets one dated at the first sweep. The app never erases a project folder: "Delete now" and the sweep hand the folder to the Mac's Trash.
10. **Native code.** One Rust file per feature under `src-tauri/src/` and one wrapper per feature under `src/native/`, each wrapper with a browser-preview branch so specs run. The commands and their signatures are fixed in MY06; later tasks fill them in and do not edit `lib.rs`. Feature flags on the `objc2-*` crates already in `Cargo.toml` are requested from the orchestrator, who edits `Cargo.toml`; a new crate or npm package is a stop-and-ask to the owner.
11. **Interface checklist** (the accounting of past fixes; MY01 writes it into `docs/design-system.md`). Before a UI task is sent to review the worker confirms each line:
    1. No `margin`, `padding`, `gap`, `height` or `min-height` in the task's CSS: spacing comes from `.stack`, `.cluster`, `.row`, `.bar`, `.panel`, `.menu`, `.gap-N`, `.indent`, `.depth`, `.slot`, `.flush-start/end`. New CSS files enter `layoutBudget.json` at 0. (Past class: spacing set inside components.)
    2. Delete an old declaration; never override it with a later one.
    3. No hover or focus fill, weight change, scale, stroke or text-shadow of its own: text controls take the shared `--emph-bold` rule; standalone icons take `icon-magnify.css`; toolbar icons take the dock. Nothing moves its neighbours. (Past classes: hover shifting neighbours, blurry hover text in WebKit, grey boxes.)
    4. Selection is weight and colour, never a fill. The only exceptions are the ones already written in `docs/design-system.md` (fills at lines 171-178, fonts at line 14, label emphasis at line 151, the icon grow in `icon-magnify.css`; line numbers reported by a helper). A new exception needs the owner's yes and a line in that document.
    5. Colours only from tokens; light and dark both defined; check both in screenshots. Square corners, 1 px `--line` separators, popovers on the raised surface with opaque rows.
    6. Type only from `--type-*` tokens, 12 px minimum, `--ui-font` for interface text. Sidebar rows 13 px and never bold.
    7. Icons 16 px, chevrons 14 px, 24 by 24 hit areas, one row height per menu (`.menu`), optical alignment through `.flush-*` and `.slot`.
    8. Menus and popovers stay inside the window (`tests/popover-bounds.spec.ts` pattern); focus rings are not clipped by `overflow`.
    9. Every hover-only control has a keyboard path; view toggles sit left of add buttons and appear on hover or focus.
    10. Motion only on transform, opacity, clip-path, visibility with the duration tokens; Reduce Motion respected.
    11. UI dash separators are `--`. No helper captions under controls.
    12. Chromium passing is not proof for WebKit: say CLAIMED, and list what the owner should look at.
12. **Ownership.** The four chain files are edited only by the task holding that chain at the time: App (`src/App.tsx`), Writer (`src/Writer.tsx`, `src/editor/editor.css`), Sidebar (`src/components/ProjectSidebar.tsx`), Projects (`src/components/ProjectLibrary.tsx`, `src/library/Outline.tsx`, `src/library/outline.css`). `src/styles.css` is edited only by MY08, MY17 and (split rules only) MY59. `src/layoutBudget.json` and `tests/layout-invariants.spec.ts` are edited by the orchestrator on a worker's request. A task that finds it needs a file it does not own stops and messages the orchestrator.
13. **People.** Fable orchestrates and is the integrating agent; it writes no feature code. Each task names Sonnet or Haiku. Every task is reviewed by Opus: from the diff and test output for pure logic, with light and dark screenshots for anything visible. After a second rejection the task goes to an Opus worker with both review notes. An Opus reviewer also rules on every difference between the plan and the code (Decision 18). Workers hand off after about 40 tool calls if not done. At most 20 agents run at once.
14. **Tests.** New browser specs are `tests/my-<slug>.spec.ts`, seed their own project through `tests/layout-helpers.ts` or `tests/pages-helpers.ts`, and save screenshots only when `MY_SHOTS` is set. New unit tests sit beside their file. Every new test is run before its code and seen to fail.
15. **Standard checks**, named in each task: **TSC** = `npx tsc -b` reports no errors. **UNIT(x)** = `npx vitest run x` all pass. **BUDGET** = `npx vitest run src/layoutPrimitives.test.ts` passes with no number raised. **E2E(x)** = holding the serial lock, after `npm run build`, `PLAYWRIGHT_PREVIEW=1 PLAYWRIGHT_PORT=1420 npx playwright test x --trace off --output test-results/<task>` all pass. **CARGO(x)** = `cargo test --locked --offline --manifest-path src-tauri/Cargo.toml --jobs 1 x -- --test-threads=1` all pass.
16. **Wave gate.** When every task in a wave is approved: TSC, `npm test`, CARGO with no filter, the full browser suite at three workers (any failure re-run alone before it counts), a check that every number in `src/layoutBudget.json` is equal to or below its value at `90a0955`, then one local commit by the orchestrator titled `Make it yours, wave N: <summary>`, no credit line, never pushed. The commit stages only the paths named in that wave's tasks, one by one after `git status`; never `git add -A`, and never screenshots, `team/`, `scripts/__pycache__/` or `graphify-out/`. A wave that cannot pass is repaired before the next starts.
17. **Selectors kept.** Existing class names and accessible names that specs use stay unless a task names the spec it rewrites.
18. **When the code is not what the plan says** (owner's change, 2026-12-01). A worker who finds a file, line, name or behaviour different from the plan does not stop cold. The worker writes the difference into the task notes (what the plan says, what the code says, with path and line) and messages the orchestrator, then carries on with any step the difference does not touch. An Opus reviewer opens the real code, decides how the task goes forward (adjusted steps, a changed file list, a hand-over to another task, or a change to a neighbour's Interfaces), writes that ruling into the task notes and tells every task it affects; the orchestrator updates the board's file reservations to match. The worker then continues from the ruling. This replaces every "file differs from Context" stop in the tasks below. Four kinds of stop still go to the owner and nobody else: anything that could lose or alter saved writing, a choice the user would see that the plan did not decide, a new package or crate, and a new exception to the interface rules.

## Tasks
Order inside a wave is free unless "After" says otherwise. "Chain" names the shared file a task holds (Decision 12). Every task ends with the worker's notes in `docs/agent-work/2026-12-01-make-it-yours/notes/MYnn.md` (what changed, check output, screenshots for UI).

### Wave 0 -- groundwork (everything else waits for this)

#### MY01 -- Record the baseline and write the rules down -- Sonnet
- Files: create `docs/agent-work/2026-12-01-make-it-yours/BASELINE.md`, `tests/my-defaults.spec.ts`, `src/export/defaults.test.ts`; modify `AGENTS.md`, `docs/design-system.md`.
- Interfaces: provides `tests/my-defaults.spec.ts` (kept green by every later task) and the "Before you touch the interface" section of `docs/design-system.md`.
- Steps:
  1. On the untouched tree run TSC, `npm test`, CARGO (no filter), `npm run build`, and the full browser suite at three workers; write every failing test and the totals into `BASELINE.md`. Re-run each failure alone and note which pass alone.
  2. Write `tests/my-defaults.spec.ts` against a fresh profile: the toolbar's existing groups in their relative order (groups the spec does not know are ignored, so later additions do not break it), the sidebar's row order including the four bottom rows, the computed values of `--paper`, `--surface`, `--text`, `--muted`, `--accent`, `--row-height`, `--type-body` in light and dark, the editor's font family and size, the page's paper width and margin, launch landing on Projects.
  3. Write `src/export/defaults.test.ts`: for each fixture in `src/export/export-fixtures.ts`, snapshot `documentBlocks(...)` and the Word file's `word/document.xml` (unzip with `jszip`, already a dev dependency).
  4. Add Decision 11 to `docs/design-system.md` as "Before you touch the interface". Build each line from the rule documents themselves (`docs/design-system.md`, `docs/portable-style-guide.md`, `AGENTS.md`, `HANDOFF.md` Rules & traps), correcting Decision 11 where the documents say otherwise and reporting each correction, and give each line its past example from `docs/agent-work/2026-11-01-ui-wave-5/REQUEST.md`, `2026-11-02-ui-wave-6/REQUEST.md`, `2026-11-12-layout-primitives/PLAN.md` and `2026-11-22-projects-outline/reviews/`.
  5. In `AGENTS.md` and `docs/design-system.md`: bottom sidebar rows may be reordered by drag, per project; Settings is tabs across the top and every setting is declared in `src/settings/defs/`; every action is declared in `src/actions/defs/`; the Projects page has a Trash and the app never erases a project folder itself.
- Acceptance check: E2E(`tests/my-defaults.spec.ts`) and UNIT(`src/export/defaults.test.ts`) pass on the untouched source; `BASELINE.md` lists totals for all five runs.
- Fail-first: on a scratch copy, swap two entries of `TOOLBAR_ORDER` (`src/Writer.tsx:127`) and see the defaults spec fail; change one fixture's alignment and see the snapshot fail; discard the scratch copy.
- Stop and ask if: the baseline has failures not in the known-intermittent list in Context; a rule edit would contradict another rule in `AGENTS.md`.
- Default if unanswered: record the failure in `BASELINE.md` and carry on with the documents.

#### MY02 -- Add the new optional fields -- Haiku -- After MY01
- Files: modify `src/model.ts`, `src/research/types.ts`, `src/research/documentSettingsDefaults.ts`, `src/editor/formatting.ts` (the `PageLayout` type and `paperGeometry` input type only), `src/model.test.ts`, `src/projectArchive.test.ts`, `src/save-queue.test.ts`, `src/storage.test.ts`.
- Interfaces: provides, all optional and unused until later tasks: `Project.settings?: Record<string, unknown>`; `Project.bottomOrder?: string[]`; `DocumentSettings.font: "serif" | "sans" | "mono" | (string & {})`; `DocumentSettings.margins?: {top:number; right:number; bottom:number; left:number}` (inches); `pageFooterText?: string`; `pageNumberStyle?: "n" | "n-of-total"`; `frontMatterEnd?: string` (id of the first body section); `notes?: "foot" | "end"`; `noteNumbering?: "continuous" | "per-section"`; `toc?: boolean`; `hyphenate?: boolean`; `paragraphLook?: "indent" | "space"`; `PageLayout.margins?: {top:number; right:number; bottom:number; left:number}` (px); `PageLayout.lineLength?: number`; `PaperId = "letter" | "a4" | "legal" | "a5" | "b5" | "executive"` replacing the two-value union; `Source.snapshot?: {assetId:string; fetchedAt:string}`.
- Steps: 1. Add the fields and types. 2. Extend the validators in `src/model.ts` so each new field is accepted when well formed and rejected when not (same style as the existing checks near `:178-292`). 3. Tests for one valid and one invalid value per field, written first. 4. Preserve-writing tests on the TypeScript side: a project carrying every new field comes back identical from `createProjectArchive` then `readProjectArchive`, from a recovery journal written and read by the save queue, from `normalized()`, and from the browser-preview store's save then load.
- Acceptance check: UNIT(`src/model.test.ts src/projectArchive.test.ts src/save-queue.test.ts src/storage.test.ts`) passes; TSC clean; UNIT(`src/export/defaults.test.ts`) unchanged.
- Fail-first: the new validator tests fail before step 2.
- Stop and ask if: widening `PaperId` or `font` breaks a type elsewhere that cannot be fixed by widening that type too.
- Default if unanswered: none -- must ask.

#### MY03 -- Build the settings list and move Settings out of App -- Sonnet -- After MY02 -- Chain: App, Writer
- Files: create `src/settings/store.ts`, `src/settings/registry.ts`, `src/settings/store.test.ts`, `src/settings/defs/general.ts`, `src/settings/defs/appearance.ts`, `src/settings/defs/sidebar.ts`, `src/settings/defs/writing.ts`, `src/settings/defs/reader.ts`, `src/settings/defs/page.ts`, `src/settings/defs/goals.ts`, `src/settings/SettingsPage.tsx`, `src/app/sessionState.ts`; modify `src/App.tsx`, `src/Writer.tsx`, `src/appearance.ts`, `src/sidebarPreferences.ts`.
- Interfaces: provides everything in Decision 2, and `SettingsPage` (default export; it receives what the moved JSX needs and MY09 is its only later editor). `src/app/sessionState.ts` holds the non-setting keys (`folio.lastProject`, `personal-word.tabs`, `personal-word.templates`, `personal-word.views.<id>`, `personal-word.split.<id>`, `personal-word.goal-baseline.<id>`) behind named functions.
- Steps:
  1. Write `store.ts` and `registry.ts` per Decision 2, tests first.
  2. Declare every existing setting as a `SettingDef` with a `legacy` or `project` accessor that reads and writes the exact shape stored today (the list is in Context, "Settings today"): restore tabs, appearance theme and palette, interface font, sidebar hover and floating, rulers, focus mode on/off, prose check on/off, reader font, size, spacing and paged, split ratio, research aside width, zoom, page layout, document settings, goals, sidebar rows shown.
  3. Replace every preference read and write in `App.tsx` and `Writer.tsx` with `useSetting`/`readSetting`/`writeSetting`, and every other `localStorage` call there with a `sessionState.ts` function. Delete the code they replace.
  4. Move the Settings JSX (`App.tsx:2682-2719`, `generalSettings()` and `projectSidebarExtras`) into `SettingsPage.tsx` unchanged in look; `App.tsx` and the Projects-page dialog render it.
- Acceptance check: UNIT(`src/settings`) passes; `grep -c localStorage src/App.tsx src/Writer.tsx` prints 0 for both; TSC clean; E2E(`tests/my-defaults.spec.ts tests/w9-settings-nav.spec.ts tests/of5-settings.spec.ts tests/appearance.spec.ts tests/shortcuts.spec.ts tests/ruler.spec.ts tests/writing-aids.spec.ts`) passes.
- Fail-first: `store.test.ts` holds, for each legacy key, a raw string captured from today's code and asserts `readSetting` returns today's value and `writeSetting` writes today's string; these fail before step 2.
- Stop and ask if: a stored shape cannot be kept byte for byte; Vitest rejects `import.meta.glob`; a setting is read during module load before the registry exists.
- Default if unanswered: none -- must ask.

#### MY04 -- Build the properties model for the Projects page -- Sonnet -- After MY02
- Files: create `src/library/properties.ts`, `src/library/properties.test.ts`; modify `src/library/folders.ts`, `src/library/folders.test.ts`, `src/libraryPreferences.ts`, `src/libraryPreferences.test.ts`, `src/library/outline.ts`, `src/library/outline.test.ts`.
- Interfaces: provides Decision 6 plus `addProperty(state, def): LibraryState`; `renameProperty(state, id, name)`; `removeProperty(state, id)` (drops its values); `setValue(state, projectId, propertyId, value: string | string[] | undefined)`; `valueOf(state, projectId, propertyId)`; `type LibraryColumn = "edited" | "words" | "sections" | "added" | `prop:${string}``; `LibraryPreferences` gains `columnWidths: Record<string, number>` (default `{}`), `dateStyle: "exact" | "relative"` (default `"exact"`), `filters: Record<string, string>` (default `{}`), and `columns` now also gives display order; `buildOutline` accepts `sort: ... | `prop:${string}`` and `filters`, and gives each project row `values: Record<string, string | string[]>`.
- Steps: 1. `parseLibrary` and `copyState` carry `properties` and `values`; malformed entries are dropped one by one; values for a project not in the list are kept (it may be in the Trash). 2. Property functions. 3. Preferences fields with defaults. 4. Sorting by a property (text and choice by name, date by date, tags by first tag; empty last) and filtering (a row shows when every filter's text is contained in that property's value, case-insensitive).
- Acceptance check: UNIT(`src/library src/libraryPreferences.test.ts`) passes; TSC clean.
- Fail-first: each new test fails before its code; one test feeds a library file in today's shape and asserts the parsed state serialises to identical JSON.
- Stop and ask if: a change would alter how a file without the new fields is written.
- Default if unanswered: none -- must ask.

#### MY05 -- Cut the export code along its seams -- Sonnet -- After MY02
- Files: create `src/page/paper.ts`, `src/page/paper.test.ts`, `src/export/document/{index,inline,blocks,notes,tables,images}.ts`, `src/export/pdf/{index,text,notes,tables,images,labels,geometry,fonts}.ts`, `src/export/docx/{index,runs,tables,notes,page,images}.ts`; delete `src/export/document.ts`, `src/export/pdf.ts`, `src/export/docx.ts` after their importers point at the new `index` files; modify importers and `src/editor/formatting.ts` (use `paper.ts`). Not touched: `src/Writer.tsx` (its paper menu moves to `src/toolbar/groups/setup.tsx` in MY10 and is widened in MY26), `src/model.ts`, `src-tauri/src/printing.rs`.
- Interfaces: provides `PAPERS: Record<PaperId, {label:string; widthIn:number; heightIn:number}>` and `paperPx(id)`, `paperPt(id)` in `src/page/paper.ts`; the module layout above, each file exporting what it exported before under the same names; `Inline` gains optional `color?: string`, `highlight?: string`; `Block` table cells gain optional `colspan?: number`, `rowspan?: number`; table blocks gain `colWidths?: number[]`; image blocks gain `caption?: Inline[]`. No behaviour changes.
- Steps: 1. Write `paper.ts` with all six sizes; replace the letter/A4 literals in `document`, `pdf`, `docx` and `formatting.ts` with it (only letter and A4 are offered in the interface until MY26). 2. Split the three files by concern, moving code without editing it. 3. Add the optional model fields; nothing reads them yet.
- Acceptance check: UNIT(`src/export src/page src/editor/formatting.test.ts`) passes including the MY01 snapshots unchanged; TSC clean; `grep -rn '"a4"' src/export src/editor/formatting.ts` prints nothing (sizes come only from `src/page/paper.ts`); `wc -l src/export/pdf/*.ts src/export/docx/*.ts src/export/document/*.ts` shows no file over 300 lines.
- Fail-first: n/a for the move (behaviour-preserving; the MY01 snapshots are the guard, shown able to fail in MY01). `paper.test.ts` is written first and fails.
- Stop and ask if: two concerns share a function that cannot be split without rewriting it; a snapshot changes; an importer of the old files is a chain file held by another task (then leave a one-line re-export at the old path and tell the orchestrator, who removes it at the gate).
- Default if unanswered: leave that function in `index.ts` and say so in the notes.

#### MY06 -- Lay the native seams -- Sonnet -- After MY02
- Files: create `src-tauri/src/{trash,backup,search,peek,health,sources,shell,menu,appicon}.rs`, `src/native/{trash,backup,search,peek,health,sources,shell,menu,appicon,links}.ts`, `src/native/native.test.ts`; modify `src-tauri/src/lib.rs`, `src-tauri/src/store.rs` (visibility and tests only), `src-tauri/capabilities/default.json`.
- Interfaces: provides these commands, registered in both handler lists (`lib.rs:247-287` and `:290-318`), each returning `Err("not built yet")` until its task fills it in, and a typed wrapper of the same name in `src/native/<feature>.ts` whose browser-preview branch is a working in-memory or `localStorage` stand-in:
  - `list_trash() -> Vec<TrashItem {id, title, deleted_at, word_count}>`; `restore_project(id)`; `trash_now(id)`; `sweep_trash(days: u32) -> u32`.
  - `backup_now(id, folder) -> String`; `list_backups(id, folder) -> Vec<BackupItem {path, made_at}>`.
  - `search_projects(query, limit: u32) -> Vec<Hit {project_id, project_title, entry_id, entry_title, snippet, offset}>`.
  - `peek_project(id) -> Peek {title, sections: Vec<{title, words}>, opening: String}`.
  - `project_health(id) -> Health {saved_at, revision, check: String, safety_copy_at: Option<String>, readable_copy_current: bool}`.
  - `folder_sources(ids: Vec<String>) -> Vec<FolderSources {project_id, project_title, sources: serde_json::Value}>`.
  - `open_external(url)` (https only), `reveal_path(path)` (only inside the storage root or the chosen backup folder) and `open_in_preview(bytes: Vec<u8>, name: String)` (writes into the system temporary folder and opens the file). These three are built for real in this task, with cargo tests for the URL and path checks, because three later tasks need them at once.
  - `set_app_menu(model: MenuModel)` where `MenuModel = Vec<{title, items: Vec<MenuItem {id, label, accelerator?, enabled, checked?, separator?, children?}>}>`; a click emits the event `folio:menu` with the item id.
  - `set_dock_icon(png: Vec<u8>)`.
  - In `lib.rs`'s run loop, `RunEvent::Opened { urls }` emits `folio:open-link` with the URL strings.
  - In `store.rs`: `pub(crate)` access to the storage root, `dir(id)` and a read-only connection for the new files; nothing else changes.
- Steps: 1. Create the files and stubs. 2. Register and wrap. 3. Add cargo tests in `store.rs`: a project carrying an unknown top-level field `settings` and `bottomOrder` survives save, load, snapshot, version load and the mirror `project.json`; `library.json` with `properties` and `values` round-trips.
- Acceptance check: CARGO (no filter) passes, including the `shell` tests (a non-https URL and a path outside the allowed roots are refused); UNIT(`src/native`) passes (each wrapper's preview branch returns the documented shape); TSC clean; `npm run tauri build -- --debug --no-bundle` compiles (serial lock held; do not launch).
- Fail-first: the two cargo round-trip tests are written first; if they pass at once, note that the store already preserves the fields and keep them as guards.
- Stop and ask if: `RunEvent::Opened` does not exist in the locked Tauri version; a round-trip test fails (a Preserve-writing problem: stop everything and tell the orchestrator); a command needs a capability entry not listed.
- Default if unanswered: none -- must ask.

#### MY07 -- Build the actions list and make every surface read it -- Sonnet -- After MY03 -- Chain: App, Writer
- Files: create `src/actions/registry.ts`, `src/actions/context.ts`, `src/actions/registry.test.ts`, `src/actions/defs/{file,edit,view,go,format,insert}.ts`, `src/app/overlays.ts`; modify `src/App.tsx`, `src/Writer.tsx`, `src/components/CommandPalette.tsx`, `src/components/ContextMenu.tsx`, `src/settings/ShortcutsSettings.tsx`, `src/shortcuts/store.ts`; delete `src/shortcuts/registry.ts`, `src/editor/shortcuts.ts` once nothing imports them.
- Interfaces: provides Decisions 3 and 4. Later tasks add files to `src/actions/defs/` and `src/app/overlays/` and call `useAppContext()`; they never edit `App.tsx` to add an action. Until MY11 lands, `ctx.mutate` accepts `opts` and ignores them, and `ctx.notify` shows its text without the button.
- Steps:
  1. Write the registry and context, tests first (ids unique; chord clash detection reuses `chordProblem`; overrides from `folio.workspace.shortcuts` still apply to the old ids).
  2. Declare today's 12 actions and the fixed editor commands (undo, redo, bold, italic, underline, strikethrough, bullet list, numbered list, block quote, normal text, heading 1, heading 2, link, comment on selection, keep as fragment, new fragment, add header, go to each destination, zoom in, zoom out, open settings) as `ActionDef`s. Give strikethrough the key it has in the editor today and resolve the Shift+Cmd+S clash with Take snapshot by keeping Take snapshot's key and showing the clash to the orchestrator.
  3. `App.tsx`: build `AppContext` once; replace `runAppAction`, the palette command builder and the global keydown with `runAction`. The palette lists every enabled action, with no project open too (actions with `where: "projects"` or `"app"`), recent five first.
  4. `Writer.tsx`: toolbar buttons and editor key handling call `runAction`; all hint text comes from `hintFor`. Remove the hard-coded hint strings.
  5. `ContextMenu` callers append `actionsFor(target)` after their existing items, under a rule.
  6. `ShortcutsSettings` lists every action whose `fixedChord` is not true.
  7. Add the overlay slot and render it once in `App.tsx`.
- Acceptance check: UNIT(`src/actions src/shortcuts`) passes; `grep -rn "⌘\|Cmd+" src/Writer.tsx src/App.tsx` finds no typed-in key hints; E2E(`tests/shortcuts.spec.ts tests/my-defaults.spec.ts tests/writing.spec.ts tests/w9-prose-menu.spec.ts tests/my-palette.spec.ts`) passes, where `tests/my-palette.spec.ts` (new) checks the palette on the Projects page, a formatting action run from the palette, and a rebound formatting key.
- Fail-first: `tests/my-palette.spec.ts` fails on the tree before this task (palette empty on Projects).
- Stop and ask if: an editor command cannot be driven from outside the editor without changing typing behaviour; the snapshot/strikethrough clash is real in the built app.
- Default if unanswered: for the clash, none -- must ask; otherwise none.

#### MY08 -- Build looks -- Sonnet -- After MY03
- Files: create `src/looks/looks.ts`, `src/looks/looks.test.ts`, `src/looks/builtin.ts`, `src/settings/defs/look.ts`, `tests/my-looks.spec.ts`; modify `src/appearance.ts`, `src/styles.css` (only if a token a look needs is missing from `:root`).
- Interfaces: provides Decision 5. `LookToken` = `--paper | --surface | --sidebar | --line | --text | --muted | --accent-plain | --selection | --page | --desk | --type-scale | --density`; `BUILT_IN_LOOKS` = default, Paper, Sepia, Night, High contrast; `parseLook(raw): Look | null` (rejects unknown tokens and values that are not a colour, a number or a keyword from a fixed list); `saveCustomLook(look)`, `deleteCustomLook(id)`, `customLooks()`.
- Steps: 1. Model, parser and storage, tests first. 2. `applyAppearance` calls `applyLook` as its last step, so neither call site changes and `App.tsx` is not touched. 3. Add `--page` and `--desk` to `:root` with today's values and use them where the page and its background are painted. 4. Draw the four looks from the tokens; High contrast meets 7:1 for text on its surfaces. 5. A choice setting `look.id` on the Appearance tab.
- Acceptance check: UNIT(`src/looks`) passes; E2E(`tests/my-looks.spec.ts tests/my-defaults.spec.ts tests/appearance.spec.ts`) passes: the default look leaves every computed token equal to the baseline; each built-in look changes `--paper`; a look file with an unknown token is refused; BUDGET passes.
- Fail-first: `tests/my-looks.spec.ts` fails before the code.
- Stop and ask if: a look cannot be expressed without editing component CSS; adding `--page`/`--desk` changes any baseline value.
- Default if unanswered: none -- must ask.

#### MY09 -- Turn Settings into tabs -- Sonnet -- After MY07 -- Chain: App (one call site)
- Files: create `src/components/Tabs.tsx`, `src/components/tabs.css`, `src/settings/SettingRow.tsx`, `src/settings/settings-page.css`, `tests/my-settings-tabs.spec.ts`; modify `src/settings/SettingsPage.tsx`, `src/settings/GeneralSettings.tsx`, `src/settings/AppearanceSettings.tsx`, `src/export/ExportPanel.tsx` (wrapping only), `tests/w9-settings-nav.spec.ts` (rewritten for tabs), `tests/of5-settings.spec.ts`, `tests/appearance.spec.ts` (selectors only), `src/App.tsx` (only the body of `ctx.openSettings` and the removal of the `SettingsNav` import); delete `src/settings/SettingsNav.tsx`, `src/settings/settings-nav.css`.
- Interfaces: provides `Tabs` (`{tabs:{id:string; label:string}[]; value:string; onChange:(id:string)=>void; label:string}`, roles `tablist`/`tab`/`tabpanel`, arrow keys move between tabs); `openSettingsTab(id: TabId)` replacing `scrollToSettingsSection`; `SettingRow` renders one `SettingDef` by its `control`, with a reach mark ("Every project" or "This project") and a per-row Reset shown on hover or focus. Each tab shows its registered settings grouped by `group` in `order`, then that tab's bespoke blocks (Shortcuts list, Goals, the export form, Templates, fonts). A search box filters across all tabs by label and keywords and shows matches under their tab names. "Reset all settings" sits at the end of General behind an Undo notice.
- Steps: 1. `Tabs` on the layout primitives; the active tab is weight and colour with a 1 px rule, no fill unless the owner's "active-tab fill" exception already applies to `ProjectTabs` (match it). 2. Rebuild `SettingsPage` on tabs; each tab scrolls on its own; the tab last opened is remembered per window session. 3. Keep the Projects-page dialog working with the same component and no project tabs (Goals and project-only settings hidden there). 4. Rewrite the three specs' selectors.
- Acceptance check: E2E(`tests/my-settings-tabs.spec.ts tests/w9-settings-nav.spec.ts tests/of5-settings.spec.ts tests/appearance.spec.ts tests/w9-fonts.spec.ts tests/hs7-document-font.spec.ts tests/hs1-export-menu.spec.ts tests/layout-invariants.spec.ts`) passes; BUDGET passes with `settings-nav.css` removed and the two new CSS files at 0; light and dark screenshots of every tab at 1240 and 850 px wide are in the notes.
- Fail-first: `tests/my-settings-tabs.spec.ts` (eight tabs by role; arrow keys; search finds "Reveal sidebar on hover" from another tab; reset restores a default; the Export menu's "Export settings..." opens the Page tab) fails before the code.
- Stop and ask if: eight tabs do not fit at 850 px without wrapping; a bespoke block cannot sit inside a tab without a spacing declaration.
- Default if unanswered: for the width, let the tab row scroll sideways with the scroll-fade already used elsewhere.

#### MY10 -- Move the toolbar's groups into their own files -- Sonnet -- After MY07 -- Chain: Writer
- Files: create `src/toolbar/registry.ts`, `src/toolbar/registry.test.ts`, `src/toolbar/groups/{history,zoom,paragraph,font,size,marks,link,insert,lists,indent,spacing,view,aids,setup,right}.tsx`; modify `src/Writer.tsx`, `src/editor/editor.css` (one line).
- Interfaces: provides `defineToolbarGroup({id:string; order:number; overflowRank:number | "always"; render:(t:ToolbarContext)=>ReactNode})`, collected from `src/toolbar/groups/*.tsx`; `type ToolbarContext = {editor:Editor; ctx:AppContext; inMore:boolean; icon:(actionId:string, Icon:LucideIcon)=>ReactNode; panel:(id:string, label:string, Icon:LucideIcon, body:ReactNode)=>ReactNode}`; `toolbarGroups()` sorted by `order`. `Writer.tsx` keeps measuring and the More menu and maps over `toolbarGroups()`.
- Steps: 1. Registry and test (orders reproduce `TOOLBAR_ORDER`; ranks reproduce `OVERFLOW_ORDER` and `ALWAYS_VISIBLE`). 2. Move each `case` body of the switch at `Writer.tsx:1264-2099` into its file without changing markup or class names; state a group needs travels through `ToolbarContext` or lives in the group file. 3. Delete the switch and the three order arrays. 4. In `editor.css:9-12` change `opacity: 0.35` to `opacity: var(--focus-dim, 0.35)`.
- Acceptance check: `wc -l src/Writer.tsx` is under 1,700; UNIT(`src/toolbar`) passes; E2E(`tests/my-defaults.spec.ts tests/writing.spec.ts tests/w9-prose-menu.spec.ts tests/w9-font-menu.spec.ts tests/tables-context.spec.ts tests/footnotes.spec.ts tests/ruler.spec.ts tests/hover-emphasis.spec.ts tests/layout-invariants.spec.ts`) passes; BUDGET passes.
- Fail-first: n/a for the move (the specs above and the MY01 defaults spec are the guard); the registry test is written first and fails.
- Stop and ask if: a group's body shares mutable state with another group that `ToolbarContext` cannot carry cleanly; the focus-call count noted at `HANDOFF.md:104` changes.
- Default if unanswered: none -- must ask.

**Wave 0 gate** (Decision 16). Nothing in Wave 1 starts before its commit.

### Wave 1 -- everything the groundwork unblocks (run together; four tasks hold the chains)

#### MY11 -- Undo for deletes and layout changes -- Sonnet -- Chain: App
- Files: create `src/undo/stack.ts`, `src/undo/stack.test.ts`, `src/actions/defs/undo.ts`, `src/components/Notice.tsx`, `tests/my-undo.spec.ts`; modify `src/App.tsx` (the `mutate` wrapper given to `AppContext`, the notice state and render near `:542` and `:3413`, the five delete flows at `:1067, 1129, 1224, 1251` and their callers), `tests/notice.spec.ts`, `tests/housekeeping.spec.ts` (selectors for the removed dialogs).
- Interfaces: provides Decision 8: `pushUndo(entry)`, `undoLast(ctx): boolean`, `lastUndoAt(): number`; `ctx.notify(text, action?)` now renders `Notice` with one optional button and stays 10 s when it has one; action `edit.undo` (Cmd+Z, `fixedChord`) chooses between the editor and the stack by the newer timestamp. MY20 uses `ctx.notify` for project deletes.
- Steps: 1. Stack and tests. 2. `Notice` component replaces the inline notice markup. 3. Each delete (text-only footnote, section or fragment, header, source) keeps its safety snapshot, drops its `ChoiceDialog`, and shows "Deleted <name>" with Undo. 4. Page layout and ruler changes (`onLayoutChange`, `App.tsx:1984-1996`) pass `{label, undo:true}`; consecutive drags of the same ruler within 1 s fold into one entry. 5. Also fix "Undo after deleting an empty footnote" (`docs/limitations.md:71`).
- Acceptance check: UNIT(`src/undo`) and E2E(`tests/my-undo.spec.ts tests/notice.spec.ts tests/housekeeping.spec.ts tests/footnotes.spec.ts tests/ruler.spec.ts`) pass.
- Fail-first: `my-undo.spec.ts` (delete a section, press Undo, text and order return; drag a ruler, type nothing, Cmd+Z restores it; type then drag then Cmd+Z twice undoes the drag first) fails before the code.
- Stop and ask if: restoring `before` would discard an edit made in the other pane after the delete.
- Default if unanswered: in that case offer Undo only until the next project change and say so in the notice.

#### MY12 -- A toolbar you can rearrange, hide, or replace with a selection bar -- Sonnet -- Chain: Writer
- Files: create `src/settings/defs/toolbar.ts`, `src/toolbar/CustomiseToolbar.tsx`, `src/toolbar/SelectionBar.tsx`, `src/toolbar/toolbar-extra.css`, `tests/my-toolbar.spec.ts`; modify `src/Writer.tsx`, `src/toolbar/registry.ts`.
- Interfaces: provides app settings `toolbar.order: string[]` (default = registry order), `toolbar.hidden: string[]` (default `[]`), `toolbar.mode: "bar" | "selection"` (default `"bar"`); `toolbarGroups()` now applies them.
- Steps: 1. "Customise toolbar" block on the Writing tab: the groups as a list reordered with `useDragReorder`, each with a show/hide toggle; `history` and `right` cannot be hidden. 2. `"selection"` mode hides the bar and shows `SelectionBar` (bold, italic, underline, link, highlight if present, comment) above a non-empty selection, positioned with the existing floating helper and kept inside the window. 3. Fix "the More menu stays open after a row click" (`docs/limitations.md:81`).
- Acceptance check: E2E(`tests/my-toolbar.spec.ts tests/my-defaults.spec.ts tests/popover-bounds.spec.ts tests/hover-emphasis.spec.ts`) passes; BUDGET passes; light and dark screenshots of the customise block and the selection bar in the notes.
- Fail-first: `my-toolbar.spec.ts` (reorder survives reload; hidden group is absent and its actions still run from the palette; selection bar appears and applies bold; More menu closes after a row click) fails first.
- Stop and ask if: the selection bar needs a hover or fill rule the checklist forbids.
- Default if unanswered: none -- must ask.

#### MY13 -- Reorder the bottom sidebar rows by drag -- Sonnet -- Chain: Sidebar
- Files: modify `src/components/ProjectSidebar.tsx`, `src/organization/groups.ts`, `src/organization/groups.test.ts`; create `tests/my-bottom-rows.spec.ts`.
- Interfaces: uses `Project.bottomOrder` (MY02). Provides `bottomRows(project): string[]` in `groups.ts` (saved order first, then any of `read, comments, history, settings` missing from it, hidden ones removed, Settings never hidden).
- Steps: 1. `bottomRows` with tests. 2. Give the bottom rows a `DragScope` like the other groups and Option+Up/Down; a drop writes `bottomOrder` through `ctx.mutate` with Undo. 3. The palette's destination order follows `bottomRows`.
- Acceptance check: UNIT(`src/organization/groups.test.ts`) and E2E(`tests/my-bottom-rows.spec.ts tests/my-defaults.spec.ts tests/drag-reorder.spec.ts tests/sidebar-selection.spec.ts`) pass.
- Fail-first: the spec (drag History above Read; order survives reload and is per project) fails first.
- Stop and ask if: the bottom rows' own look (`AGENTS.md:17`) cannot be kept while they are draggable.
- Default if unanswered: none -- must ask.

#### MY14 -- Your own columns on the Projects page -- Sonnet -- After MY04 -- Chain: Projects
- Files: modify `src/components/ProjectLibrary.tsx`, `src/library/Outline.tsx`, `src/library/outline.css`, `src/library/columnMenu.ts`, `src/library/columnMenu.test.ts`, `src/library/useLibrary.ts`; create `src/library/PropertyCell.tsx`, `src/library/PropertyEditor.tsx`, `tests/my-columns.spec.ts`.
- Interfaces: uses MY04. Provides in the DOM: header cells and row cells `.col-prop` with `data-prop="<id>"`; the header menu gains "Add column...", and per property "Rename", "Edit choices", "Remove column"; header cells can be dragged to reorder and their right edge dragged to resize (width saved in `columnWidths`); a "Dates" row in the sort menu switches exact and relative.
- Steps: 1. Render property columns after the built-in ones in `columns` order from one grid template, so header and rows stay aligned at every depth. 2. Cells edit in place: text input, choice menu, date input, tags as comma-separated text; folders show nothing. 3. Clicking a header sorts by it; a "Filter..." item in the header menu sets that column's filter and a small mark shows a filter is on. 4. Removing a column asks once through an Undo notice. 5. Under 700 px only Name and Edited show, as today.
- Acceptance check: UNIT(`src/library`) and E2E(`tests/my-columns.spec.ts tests/ob-outline.spec.ts tests/ob-sort-menu.spec.ts tests/ob-drag.spec.ts tests/ob-pins.spec.ts tests/layout-invariants.spec.ts`) pass; BUDGET passes; light and dark screenshots with two custom columns at three depths in the notes.
- Fail-first: `my-columns.spec.ts` (add a "Status" choice column, set values, sort and filter by it, resize and reorder, all surviving reload; every column's right edge equal on all rows) fails first.
- Stop and ask if: in-place editing needs a spacing declaration; a kept selector from the outline plan cannot be kept.
- Default if unanswered: none -- must ask.

#### MY15 -- Change the key for any action; save and load key sets -- Sonnet
- Files: modify `src/settings/ShortcutsSettings.tsx`, `src/settings/shortcuts-settings.css`; create `src/actions/keyset.ts`, `src/actions/keyset.test.ts`, `tests/my-keys.spec.ts`.
- Interfaces: uses Decision 3 and 7. Provides `exportKeySet(): string`, `importKeySet(text): {applied:number; refused:string[]}`.
- Steps: 1. The list groups actions by `group`, has a filter box, shows clashes inline, and offers Reset per row and Reset all. 2. "Save key set..." and "Load key set..." buttons use `.pwkeys`. Loading refuses a file that would bind a reserved chord and applies nothing.
- Acceptance check: UNIT(`src/actions/keyset.test.ts`) and E2E(`tests/my-keys.spec.ts tests/shortcuts.spec.ts`) pass; BUDGET passes.
- Fail-first: the spec (rebind Bold, reload, the new key bolds and the hint in the palette shows it; save and load round-trips) fails first.
- Stop and ask if: a formatting key cannot be rebound without losing the editor's own default.
- Default if unanswered: mark that action `fixedChord` and list it in the notes.

#### MY16 -- A real Mac menu bar -- Sonnet
- Files: modify `src-tauri/src/menu.rs`, `src/native/menu.ts`; create `src/actions/menuModel.ts`, `src/actions/menuModel.test.ts`, `src/app/overlays/MenuBridge.tsx`, `src/actions/defs/print.ts`.
- Interfaces: uses `set_app_menu`, `folio:menu`, `open_in_preview` (MY06). Provides `buildMenuModel(actions, ctx): MenuModel` (App menu with About, Settings Cmd+comma, Quit; File; Edit with the system Undo, Cut, Copy, Paste, Select All roles plus find; View; Insert; Format; Go; Window; Help); action `file.print` ("Print...": builds the PDF with the existing exporter and hands the bytes to `open_in_preview`, so the user prints from Preview).
- Steps: 1. `menuModel.ts` and tests (every action appears once under its `group`; accelerators follow rebinding; disabled when `enabled` is false). 2. `menu.rs` builds the Tauri menu from the model, keeping the standard Edit roles so text fields work. 3. `MenuBridge` sends the model when actions, keys or enabled states change and runs `runAction` on `folio:menu`.
- Acceptance check: UNIT(`src/actions/menuModel.test.ts`) and CARGO(`menu`) pass (a model converts to a menu with the same item count and accelerators); the debug app compiles. Hand-test sheet lines: every menu opens, Cmd+comma opens Settings, Help has a search field.
- Fail-first: both tests written first.
- Stop and ask if: a menu accelerator would fire twice (once from the menu, once from the page's key handler); Print needs a new command.
- Default if unanswered: for double firing, the menu item carries the label only and the page keeps the key.

#### MY17 -- Accent, page and desk colour, text size, density, own header colours -- Sonnet -- After MY08 -- holds `src/styles.css`
- Files: create `src/settings/defs/appearance-extra.ts`, `src/looks/controls.ts`, `src/looks/controls.test.ts`, `tests/my-appearance.spec.ts`; modify `src/styles.css`, `src/appearance.ts`, `src/model.ts` (the `Swatch` validator), `src/components/ContextMenu.tsx` (swatch row gains "Custom...").
- Interfaces: provides app settings `accent: "default" | "system" | <#rrggbb>`, `page.colour` and `desk.colour` (`"default"` or a colour), `page.whiteInDark: boolean` (default false), `text.scale: 0.9 | 1 | 1.1 | 1.2` (default 1), `density: "compact" | "regular" | "roomy"` (default regular). `Swatch` also accepts `#rrggbb`.
- Steps: 1. Each setting maps to look tokens applied over the chosen look (`controls.ts`, tested). 2. Make the type and row-size tokens in `:root` multiply by `--type-scale` and `--density` with both defaulting to 1, changing no computed baseline value. 3. `"system"` accent uses the `AccentColor` keyword. 4. A custom header colour sets `--tint` inline for that header.
- Acceptance check: UNIT(`src/looks`) and E2E(`tests/my-appearance.spec.ts tests/my-defaults.spec.ts tests/appearance.spec.ts tests/layout-invariants.spec.ts`) pass; BUDGET passes; screenshots of compact and roomy, light and dark, in the notes.
- Fail-first: the spec (accent changes `--accent`; roomy raises row height; scale 1.2 raises body size; defaults leave the baseline untouched) fails first.
- Stop and ask if: WebKit ignores `AccentColor`; scaling type breaks the 12 px floor test.
- Default if unanswered: drop the "system" option and say so.

#### MY18 -- Save a setup; defaults for new projects; share looks and templates -- Sonnet -- After MY08
- Files: create `src/settings/setupFile.ts`, `src/settings/setupFile.test.ts`, `src/settings/defs/defaults.ts`, `src/looks/lookFile.ts`, `src/templates/templateFile.ts`, `src/templates/templateFile.test.ts`, `src/settings/SetupBlock.tsx`, `tests/my-setup.spec.ts`.
- Interfaces: uses Decision 7. Provides `exportSetup(): string` (every app-reach setting, key overrides, custom looks, toolbar settings), `importSetup(text)`; app setting `newProject.defaults: {documentSettings?, pageLayout?, templateId?}`; `applyNewProjectDefaults(project): Project` called from the "create" action; look and template save/load buttons.
- Steps: 1. File functions, tests first; import validates everything before applying anything and takes no project data. 2. A block on General: "Save my setup...", "Load a setup...", "Use this project's page and export settings for new projects", "Clear". 3. Save/load buttons beside the look chooser and in Templates.
- Acceptance check: UNIT(`src/settings/setupFile.test.ts src/templates`) and E2E(`tests/my-setup.spec.ts`) pass.
- Fail-first: the spec (change three settings, save, reset all, load, values return; a new project picks up the saved page settings) fails first.
- Stop and ask if: creating a project is not reachable without editing `App.tsx`.
- Default if unanswered: hand the one-line call to the App chain holder through the orchestrator.

#### MY19 -- A switch for smart quotes and dashes -- Haiku
- Files: create `src/settings/defs/typing.ts`, `tests/my-typing.spec.ts`; modify `src/editor/extensions.ts`.
- Interfaces: provides app setting `typing.smart: boolean` (default true); `documentExtensions(opts?: {smart?: boolean})`.
- Steps: 1. Leave Typography out when `smart` is false; the schema is unchanged either way. 2. The writer passes the setting and remounts the editor when it changes. 3. In the notes, record whether right-clicking a misspelt word in the built app offers the Mac's Learn Spelling (for the hand-test sheet; do not launch the app).
- Acceptance check: UNIT(`src/model.test.ts`) and E2E(`tests/my-typing.spec.ts`) pass.
- Fail-first: the spec (with the switch off, typing `"a" -- b` stays straight) fails first.
- Stop and ask if: passing the option needs `Writer.tsx`.
- Default if unanswered: hand the call site to the Writer chain holder through the orchestrator.

#### MY20 -- Trash -- Sonnet
- Files: modify `src-tauri/src/trash.rs`, `src/native/trash.ts`; create `src/library/Trash.tsx`, `src/library/trash.css`, `src/actions/defs/trash.ts`, `src/settings/defs/trash.ts`, `src/app/overlays/TrashSweep.tsx`, `src/library/trash.test.ts`.
- Interfaces: uses Decision 9, `ctx.notify` (MY11). Provides the four trash commands working; `Trash` component (`{onClose: () => void}`) listing title, deleted date, words, with Restore and Delete now; actions `project.delete` (set aside, write `deleted-at.txt`, notice "Moved to Trash" with Undo = restore) and `projects.showTrash`; app setting `trash.days: 0 | 7 | 30 | 90` (default 30; 0 = never); `TrashSweep` calls `sweep_trash(days)` once per launch.
- Steps: 1. `trash.rs`: list folders named `<uuid>.deleted`, reading the title from their database read-only; restore renames back and refuses if a live project has that id; `trash_now` hands the folder to the Mac's Trash with `NSFileManager.trashItemAtURL` (ask the orchestrator for the `NSFileManager` feature flag); `sweep_trash` does that for folders whose date is older than `days`, and writes today's date into folders that have none. 2. Cargo tests in a temp root: listing, restore, restore refusal, the date file, sweep with a back-dated file (inject the trash step so the test never touches the real Trash). 3. Component, actions and preview stand-in.
- Acceptance check: CARGO(`trash`) and UNIT(`src/library/trash.test.ts src/native`) pass; `grep -n "remove_dir_all\|remove_dir(" src-tauri/src/trash.rs` finds nothing.
- Fail-first: each cargo test fails against the stub.
- Stop and ask if: handing a folder inside the app-data area to the Trash fails or is refused by macOS; a set-aside folder's database cannot be read.
- Default if unanswered: on a failed hand-over leave the folder where it is and show an error; never erase.

#### MY21 -- Duplicate a project or a section -- Sonnet
- Files: create `src/organization/duplicate.ts`, `src/organization/duplicate.test.ts`, `src/actions/defs/duplicate.ts`, `tests/my-duplicate.spec.ts`.
- Interfaces: provides `duplicateEntry(project, entryId): Project` (copy placed after the original in the same header, title "<title> copy", new id, footnote records and comment anchors copied with new ids); `duplicateProject(project, assets): {project: Project; assets}` (new id, revision 1, title "<title> copy"); actions `section.duplicate` (target section and fragment) and `project.duplicate` (target project).
- Steps: 1. Pure functions, tests first. 2. Actions: the section copy goes through `ctx.mutate` with Undo; the project copy loads the project, stages its assets and calls `storage.createProjectWithAssets`.
- Acceptance check: UNIT(`src/organization/duplicate.test.ts`) and E2E(`tests/my-duplicate.spec.ts`) pass.
- Fail-first: tests first; the spec (duplicate a section with a footnote and an image; both keep working in the copy; duplicate a project from its row menu) fails first.
- Stop and ask if: footnote ids are assumed unique across the project somewhere a copy would break.
- Default if unanswered: none -- must ask.

#### MY22 -- Search inside every project -- Sonnet
- Files: modify `src-tauri/src/search.rs`, `src/native/search.ts`; create `src/library/SearchResults.tsx`, `src/library/search-results.css`, `src/library/searchResults.test.ts`.
- Interfaces: provides `search_projects` working (case-insensitive, whole query as a phrase, section and fragment text, at most `limit` hits, each with 80 characters of context); `SearchResults` (`{query: string; onOpen: (projectId: string, entryId: string, offset: number) => void}`) grouping hits by project.
- Steps: 1. `search.rs` opens each project read-only inside one read transaction; damaged projects are skipped, never repaired. 2. Cargo tests with three temp projects. 3. Component and preview stand-in.
- Acceptance check: CARGO(`search`) and UNIT(`src/library/searchResults.test.ts src/native`) pass.
- Fail-first: cargo tests fail against the stub.
- Stop and ask if: a search over 50 projects of 100,000 words takes over one second in the cargo benchmark the task adds.
- Default if unanswered: ship it with a "Searching..." state and report the timing.

#### MY23 -- Peek at a project -- Sonnet
- Files: modify `src-tauri/src/peek.rs`, `src/native/peek.ts`; create `src/library/Peek.tsx`, `src/library/peek.css`, `src/library/peek.test.ts`.
- Interfaces: provides `peek_project` working (title, each section's title and words in order, the first 1,200 characters of the first section's text); `Peek` (`{projectId: string; anchor: DOMRect; onClose: () => void}`), a popover that closes on Space, Escape or outside press.
- Steps: 1. Rust and cargo test. 2. Component on the popover primitive, inside the window at any row.
- Acceptance check: CARGO(`peek`) and UNIT(`src/library/peek.test.ts`) pass.
- Fail-first: tests fail against the stub.
- Stop and ask if: none expected.
- Default if unanswered: n/a.

#### MY24 -- Alignment buttons, highlighter, text colour -- Sonnet
- Files: create `src/toolbar/groups/align.tsx`, `src/toolbar/groups/colour.tsx`, `src/actions/defs/formatMore.ts`, `src/editor/colours.ts`, `tests/my-format.spec.ts`; modify `src/editor/formatting.ts`, `src/editor/formatting.test.ts`, `src/export/document/inline.ts`, `src/export/document/blocks.ts`, `src/export/pdf/text.ts`, `src/export/docx/runs.ts`, the matching export tests.
- Interfaces: provides `textFormat` attributes `color` and `highlight` holding one of eight names from `colours.ts` (the swatch names), rendered through tokens so both themes stay readable; actions `format.alignLeft|Center|Right|Justify`, `format.highlight.<name>`, `format.colour.<name>`, `format.clearColour`; `Inline.color`, `Inline.highlight` filled; justify honoured in Word and PDF (the last line of a paragraph stays left).
- Steps: 1. Attributes with parse and render, tests first. No new mark, so the Rust list is unchanged; MY28, which holds `store.rs`, adds the cargo test that a `textFormat` mark carrying both attributes saves. 2. Toolbar groups placed after `marks`. 3. Exports: Word run colour and shading; PDF text colour and a filled rectangle behind highlighted runs; justify by word spacing in PDF.
- Acceptance check: UNIT(`src/editor/formatting.test.ts src/export`) passes with the MY01 snapshots unchanged; E2E(`tests/my-format.spec.ts tests/my-defaults.spec.ts`) passes.
- Fail-first: tests first; the spec (justify a paragraph, highlight a word, reload, both persist) fails first.
- Stop and ask if: a colour cannot be read on the dark page; justification changes a snapshot of unjustified text.
- Default if unanswered: none -- must ask.

#### MY25 -- Headings list and table of contents -- Sonnet
- Files: create `src/editor/headings.ts`, `src/editor/headings.test.ts`, `src/toolbar/groups/outline.tsx`, `src/export/document/toc.ts`, `src/export/pdf/toc.ts`, `src/settings/defs/toc.ts`, `tests/my-headings.spec.ts`; modify `src/export/pdf/index.ts`, `src/export/docx/index.ts`.
- Interfaces: provides `headingsOf(doc): {level: 1 | 2; text: string; pos: number}[]`; a toolbar panel "Headings" listing them, a click scrolling to and selecting the heading; project setting `documentSettings.toc` (default false) on the Page tab; when on, Word gets a table-of-contents field after the title page and PDF gets a contents page with section titles, headings and page numbers.
- Steps: 1. `headingsOf` and tests. 2. Panel. 3. `document/toc.ts` builds entries from sections and headings. 4. Word: the library's table-of-contents element. 5. PDF: lay the body out once to learn page numbers, then lay out again with the contents page in front; if the contents page count changes the numbers, lay out a third time and stop.
- Acceptance check: UNIT(`src/editor/headings.test.ts src/export`) passes with snapshots unchanged when `toc` is off; E2E(`tests/my-headings.spec.ts`) passes.
- Fail-first: tests first.
- Stop and ask if: the PDF's page numbers do not settle in three passes; the Word field needs the user to press "Update" (say so in the notes for the user guide).
- Default if unanswered: three passes, then accept.

#### MY26 -- Four margins and six paper sizes -- Sonnet -- After MY24
- Files: create `src/settings/defs/pageGeometry.ts`, `src/page/margins.ts`, `src/page/margins.test.ts`, `tests/my-page-setup.spec.ts`; modify `src/toolbar/groups/setup.tsx`, `src/editor/formatting.ts` (`paperGeometry`), `src/editor/pagination.ts`, `src/export/pdf/geometry.ts`, `src/export/docx/page.ts`, `src/export/ExportPanel.tsx` (margin control only).
- Interfaces: provides `screenMargins(layout): {top,right,bottom,left}` (px; falls back to the single `margin` on all sides) and `exportMargins(settings): {top,right,bottom,left}` (inches; falls back to `marginInches`); the Page setup popover and the export form each show four fields with a link toggle that keeps them equal, on by default; the paper menu lists all six sizes from `PAPERS`; the ruler's and the export form's minimum are both 0.5 in (`docs/limitations.md:54`).
- Steps: 1. Helpers and tests: a project without the new fields yields exactly today's geometry. 2. Page view and rulers use `screenMargins`. 3. Exports use `exportMargins` and `PAPERS`. 4. Remove the last paper-size literals.
- Acceptance check: UNIT(`src/page src/editor src/export`) passes with the MY01 snapshots unchanged; E2E(`tests/my-page-setup.spec.ts tests/ruler.spec.ts tests/hs8-page-numbers.spec.ts tests/my-defaults.spec.ts`) passes.
- Fail-first: tests first; the spec (set a 2 in left margin for export only; the screen page is unchanged and the Word file's left margin is 2 in; choose Legal) fails first.
- Stop and ask if: a project whose two margins differ today would export differently after this task.
- Default if unanswered: none -- must ask (the export rule in `AGENTS.md`).

#### MY27 -- Endnotes and note numbering that restarts -- Sonnet
- Files: create `src/settings/defs/notes.ts`, `tests/my-notes.spec.ts`; modify `src/export/document/notes.ts`, `src/export/pdf/notes.ts`, `src/export/docx/notes.ts`, their tests, `src/editor/footnoteLayout.ts`, `src/editor/FootnoteArea.tsx`.
- Interfaces: provides project settings `documentSettings.notes` (default `"foot"`) and `noteNumbering` (default `"continuous"`); with `"end"`, notes are gathered under a "Notes" heading at the end of the manuscript in Word, PDF and the editor's note area label; with `"per-section"`, numbers restart at 1 in each section and endnotes are grouped under each section's title.
- Steps: 1. Numbering in `document/notes.ts`, tests first. 2. Word: endnotes if the library supports them, otherwise a "Notes" section with superscript numbers. 3. PDF: notes pages after the body. 4. The editor's numbering follows the setting.
- Acceptance check: UNIT(`src/export src/editor/footnoteLayout.test.ts src/research`) passes with snapshots unchanged at the defaults; E2E(`tests/my-notes.spec.ts tests/footnotes.spec.ts`) passes.
- Fail-first: tests first.
- Stop and ask if: shortened-note and ibid. logic (`src/research/noteForms.ts`) depends on continuous numbering.
- Default if unanswered: none -- must ask.

#### MY28 -- Tables: merged cells, column widths, repeated header row -- Sonnet -- holds `src-tauri/src/store.rs` (validation only)
- Files: modify `src/editor/tables.ts`, `src/editor/TableContextMenu.tsx`, `src-tauri/src/store.rs` (`:1234-1248` and its tests), `src/export/document/tables.ts`, `src/export/pdf/tables.ts`, `src/export/docx/tables.ts`, their tests; create `src/editor/tables.test.ts`, `tests/my-tables.spec.ts`.
- Interfaces: provides real `colspan`, `rowspan` and `colwidth` attributes; menu items "Merge cells", "Split cell"; column borders that drag to resize (the table plugin's own resizing); Rust accepts spans of 1 to 50 and checks that every row covers the same number of columns counting spans; Word and PDF honour spans and widths; PDF repeats a header row at the top of each page a table continues on (`docs/limitations.md:72`).
- Steps: 1. Schema and commands from the table library already bundled with the editor. 2. Rust validation and tests, written first: a merged table saves; a ragged one is refused with today's message; a `textFormat` mark carrying `color` and `highlight` saves (the guard for MY24). 3. Exports.
- Acceptance check: UNIT(`src/editor/tables.test.ts src/export`) passes with the MY01 snapshots unchanged; CARGO(`table`) passes; E2E(`tests/my-tables.spec.ts tests/tables-context.spec.ts`) passes.
- Fail-first: tests first.
- Stop and ask if: a project saved with merged cells could no longer be opened by the previous build in a harmful way (it will refuse to save there: say so in the notes for the changelog); the PDF layout of a row-spanning cell across a page break.
- Default if unanswered: for the page break, keep a spanned group of rows together and error if it exceeds a page, as rows do today.

#### MY29 -- Images: resize and captions -- Sonnet
- Files: modify `src/editor/media.ts`, `src/editor/media.test.ts`, `src/export/document/images.ts`, `src/export/pdf/images.ts`, `src/export/docx/images.ts`, their tests; create `src/editor/image-handles.css`, `tests/my-images.spec.ts`.
- Interfaces: provides drag handles on a selected image that set `width` (height follows the ratio; never wider than the text column); an optional `caption` attribute (plain text) shown under the image and edited in place; exports draw the caption centred under the image in the body font, one size smaller.
- Steps: 1. Node view handles and caption, tests first. 2. Rust: `caption` joins the checked image fields as optional text; ask the orchestrator to schedule that two-line edit with MY28. 3. Exports.
- Acceptance check: UNIT(`src/editor/media.test.ts src/export`) passes with snapshots unchanged; E2E(`tests/my-images.spec.ts tests/t251-marker-image.spec.ts`) passes; BUDGET passes.
- Fail-first: tests first.
- Stop and ask if: the handles need pointer capture that fights the editor's drag selection.
- Default if unanswered: none -- must ask.

#### MY30 -- Any installed font; "on screen" and "exported" looks named -- Sonnet -- After MY24, MY26
- Files: create `src/settings/defs/documentLook.ts`, `tests/my-document-fonts.spec.ts`; modify `src/export/ExportPanel.tsx` (typeface control only), `src/export/pdf/fonts.ts`, `src/export/docx/runs.ts` (font name only), `src/editor/documentFont.ts`, their tests.
- Interfaces: provides `documentSettings.font` accepting any family from `useDocumentFontOptions`; the Page tab's two groups titled "On screen" and "Exported document", each with typeface, size, line spacing and margins, and a "Copy from on screen" button in the second; fonts that cannot be embedded in PDF fall back to the bundled serif with a notice naming the font.
- Steps: 1. Widen the control and resolve through `src/export/fontSource.ts`. 2. Group the existing settings under the two titles (definitions only; values and keys unchanged).
- Acceptance check: UNIT(`src/export src/editor/documentFont.test.ts`) passes with snapshots unchanged; E2E(`tests/my-document-fonts.spec.ts tests/hs7-document-font.spec.ts tests/w9-fonts.spec.ts`) passes.
- Fail-first: the spec (choose an added font as the export typeface; the Word file names it) fails first.
- Stop and ask if: a restricted font would be embedded.
- Default if unanswered: never embed it; fall back with the notice.

#### MY31 -- Paragraph look and hyphenation in exports -- Haiku -- After MY24, MY26
- Files: create `src/settings/defs/paragraphLook.ts`; modify `src/export/document/blocks.ts`, `src/export/docx/page.ts`, their tests.
- Interfaces: provides project settings `documentSettings.paragraphLook` (unset = today) and `hyphenate` (default false); `"indent"` gives body paragraphs a first-line indent and no space after, `"space"` the reverse, in Word and PDF; `hyphenate` turns on Word's automatic hyphenation. (The on-screen side is MY56.)
- Steps: 1. Apply the look where paragraph attributes are defaulted, never over a paragraph's own setting. 2. Word document setting for hyphenation.
- Acceptance check: UNIT(`src/export`) passes with snapshots unchanged when unset.
- Fail-first: tests first.
- Stop and ask if: the look would override an explicit paragraph attribute.
- Default if unanswered: explicit attributes win.

#### MY32 -- Automatic backups to a folder you choose, with a readable copy -- Sonnet
- Files: modify `src-tauri/src/backup.rs`, `src/native/backup.ts`, `src-tauri/capabilities/default.json` (through the orchestrator: `dialog:allow-open`); create `src/settings/defs/backup.ts`, `src/settings/BackupBlock.tsx`, `src/app/overlays/BackupTimer.tsx`, `src/native/backup.test.ts`.
- Interfaces: provides app settings `backup.folder: string` (default empty = off), `backup.keep: 5 | 10 | 30` (default 10); `backup_now` copies `project.json`, the project's image files, `manuscript.txt` and `fragments.txt` into `<folder>/<title> (<short id>)/<YYYY-MM-DD HHmm>/` after flushing mirrors, then removes that project's oldest backups beyond `keep` (backups only, inside the chosen folder only); `BackupTimer` backs a project up when it closes and once a day while open; the Storage tab shows the folder, "Choose...", "Back up now", "Show in Finder" and the last backup time.
- Steps: 1. Rust with cargo tests in temp folders (copy, prune count, refusal when the folder is inside the storage root, never following symlinks). 2. Settings block and timer.
- Acceptance check: CARGO(`backup`) and UNIT(`src/native/backup.test.ts`) pass.
- Fail-first: cargo tests fail against the stub.
- Stop and ask if: pruning could touch anything not created by this feature (it must match the dated folder pattern exactly).
- Default if unanswered: never prune; report.

#### MY33 -- Keep a copy of a cited web page -- Sonnet
- Files: create `src/research/pageCopy.ts`, `src/research/pageCopy.test.ts`, `src/research/PageCopyView.tsx`; modify `src/research/lookup.ts` (return the fetched HTML beside the metadata), `src/research/lookup.test.ts`.
- Interfaces: uses `Source.snapshot` (MY02). Provides `lookupUrl` returning `{source, html?}`; `keepPageCopy(projectId, sourceId, html): Promise<{assetId, fetchedAt}>` storing the HTML as a project asset; `readablePage(html): string` (text only: scripts, styles and markup removed); `PageCopyView` (`{projectId, source}`) showing that text, the address and the date. MY49 mounts it.
- Steps: 1. Pure functions, tests first. 2. Store through the existing asset staging; if assets accept images only, stop.
- Acceptance check: UNIT(`src/research/pageCopy.test.ts src/research/lookup.test.ts`) passes.
- Fail-first: tests first.
- Stop and ask if: the asset store refuses non-image data or Rust validates asset types.
- Default if unanswered: none -- must ask.

#### MY34 -- Citation check before export -- Sonnet
- Files: create `src/research/citationCheck.ts`, `src/research/citationCheck.test.ts`, `src/research/CitationCheckPanel.tsx`.
- Interfaces: provides `citationCheck(project): {kind: "missing-page" | "incomplete-source" | "uncited-source" | "note-without-source"; sourceId?: string; footnoteId?: string; entryId?: string; text: string}[]`; `CitationCheckPanel` (`{issues, onGo: (issue) => void, onExportAnyway: () => void, onCancel: () => void}`). MY49 calls it at the start of export when the list is not empty.
- Steps: 1. Rules: a cited book, chapter or journal note with no locator; a source for which `needsManualNote` is true or a required field is missing; a source cited nowhere; a footnote record with text and no source is not an issue unless empty. Tests first, using `src/research/citationFixtures`.
- Acceptance check: UNIT(`src/research/citationCheck.test.ts`) passes.
- Fail-first: tests first.
- Stop and ask if: none expected.
- Default if unanswered: n/a.

#### MY35 -- Import RIS and EndNote files; read a PDF's own details -- Sonnet
- Files: create `src/research/risImport.ts`, `src/research/risImport.test.ts`, `src/research/endnoteImport.ts`, `src/research/endnoteImport.test.ts`, `src/research/pdfDetails.ts`, `src/research/pdfDetails.test.ts`.
- Interfaces: provides `parseRis(text, existing)` and `parseEndnoteXml(text, existing)` returning what `parseBibtex` returns (they build CSL items and call `parseCslJson`); `pdfDetails(bytes): Promise<{title?: string; authors?: string[]; doi?: string; year?: string}>` read from the PDF's information fields and metadata packet with the PDF library already in the project, DOI matched by pattern. MY49 wires the file picker and the PDF attach flow.
- Steps: parsers and tests first, with fixtures for both formats and for a PDF with and without details; size limits as in `bibtexImport.ts:10-12`.
- Acceptance check: UNIT(`src/research/risImport.test.ts src/research/endnoteImport.test.ts src/research/pdfDetails.test.ts`) passes.
- Fail-first: tests first.
- Stop and ask if: reading the metadata packet needs a new package.
- Default if unanswered: information fields only.

#### MY36 -- Sources from the other projects in this folder -- Sonnet
- Files: modify `src-tauri/src/sources.rs`, `src/native/sources.ts`; create `src/research/FolderSources.tsx`, `src/research/folderSources.ts`, `src/research/folderSources.test.ts`.
- Interfaces: provides `folder_sources` working (read-only, sources only); `siblingProjectIds(library, projectId): string[]` (projects placed in the same folder, or the top level when the project is in none); `FolderSources` (`{project, onAdd: (source: Source) => void}`) listing sources not already in the project (matched with `sourceMerge`), each with "Add to this project", which copies the source with a new id and no PDF.
- Steps: Rust and cargo test; pure helpers and tests; component.
- Acceptance check: CARGO(`sources`) and UNIT(`src/research/folderSources.test.ts`) pass.
- Fail-first: tests fail against the stub.
- Stop and ask if: none expected.
- Default if unanswered: n/a.

#### MY37 -- Check for updates; what's new -- Sonnet
- Files: create `src/updates/check.ts`, `src/updates/check.test.ts`, `src/updates/UpdateBlock.tsx`, `src/app/overlays/WhatsNew.tsx`, `src/updates/changelog.ts`, `tests/my-updates.spec.ts`; modify `docs/changelog.md` (add a `## 0.3.0` heading above the entries it covers; keep the dated entries under it).
- Interfaces: uses `open_external` (MY06). Provides `checkForUpdate(current: string, fetchText): Promise<{state: "current"} | {state: "newer"; version: string; notes: string; url: string} | {state: "error"; text: string}>` reading `https://api.github.com/repos/ECMSiegel/Personal-Word/releases/latest` through the existing lookup fetch only when the button is pressed; `UpdateBlock` on General: "Check for updates", the result, a "What changed" disclosure showing the release notes, "Open the download page"; `WhatsNew` shows the bundled changelog section for the running version once, the first time that version opens (`personal-word.lastSeenVersion` in `sessionState`), and never on a first install.
- Steps: 1. Version compare and parsing, tests first with recorded responses. 2. Components.
- Acceptance check: UNIT(`src/updates`) passes; E2E(`tests/my-updates.spec.ts`) passes with the network call stubbed.
- Fail-first: tests first.
- Stop and ask if: the release notes contain HTML that would need sanitising beyond rendering as plain text.
- Default if unanswered: show them as plain text.

#### MY38 -- Dock icon colour variants -- Sonnet
- Files: modify `src-tauri/src/appicon.rs`, `src/native/appicon.ts`; create `src/settings/defs/appIcon.ts`, `src/app/overlays/AppIcon.tsx`, `src/looks/iconTint.ts`, `src/looks/iconTint.test.ts`.
- Interfaces: provides app setting `appIcon: "default" | "dark" | "cream" | "blue" | "green"` (default `"default"`); `tintIcon(pixels, variant): Uint8ClampedArray` (pure); `AppIcon` draws the bundled icon to a canvas, tints it and calls `set_dock_icon`; `"default"` sends nothing.
- Steps: 1. Tint function and tests. 2. `appicon.rs` sets the running application's icon image (ask the orchestrator for the `NSApplication` feature flag). 3. Previews of the four variants beside the setting, saved as screenshots for the owner to approve by eye.
- Acceptance check: UNIT(`src/looks/iconTint.test.ts`) passes; the debug app compiles. Hand-test line: the Dock icon changes while the app is open.
- Fail-first: tests first.
- Stop and ask if: setting the icon needs main-thread dispatch the crate set cannot do.
- Default if unanswered: none -- must ask.

#### MY39 -- Focus mode options -- Sonnet
- Files: create `src/settings/defs/focus.ts`, `src/toolbar/FocusOptions.tsx`, `tests/my-focus.spec.ts`; modify `src/editor/writingAids.ts`, `src/editor/writingAids.test.ts`, `src/toolbar/groups/aids.tsx`.
- Interfaces: provides app settings `focus.unit: "paragraph" | "sentence"` (default paragraph), `focus.dim: number` 0.1 to 0.6 (default 0.35, written to `--focus-dim` on the document root), `focus.hide: ("toolbar" | "sidebar" | "footer")[]` (default `["toolbar"]`, today's behaviour); the focus button gains a small options panel opened from a chevron beside it.
- Steps: 1. Sentence mode decorates everything outside the caret's sentence (`Intl.Segmenter`), tests first. 2. Options panel on the popover primitive. 3. Hiding the sidebar and footer uses attributes on the document root read by one new CSS file with `visibility` only.
- Acceptance check: UNIT(`src/editor/writingAids.test.ts`) and E2E(`tests/my-focus.spec.ts tests/writing-aids.spec.ts tests/my-defaults.spec.ts`) pass; BUDGET passes.
- Fail-first: tests first.
- Stop and ask if: hiding the sidebar needs `ProjectSidebar.tsx` or `App.tsx`.
- Default if unanswered: ship unit and dim only and report.

#### MY40 -- Prose check options that are remembered -- Sonnet -- After MY39
- Files: create `src/settings/defs/prose.ts`, `tests/my-prose.spec.ts`; modify `src/editor/proseCheck.ts`, `src/editor/proseCheck.test.ts`, `src/derived/prose.worker.ts`, `src/components/ProseIssues.tsx`, `src/toolbar/groups/aids.tsx`.
- Interfaces: provides app settings `prose.rules: Record<string, boolean>` (today's four on; new rules `adverbs`, `cliches`, `openers` off), `prose.longSentence: number` (default 40), `prose.ignore: string[]`; project setting `prose.projectIgnore: string[]`; rules read these; the panel gains "Options" (thresholds, word lists) under the rule switches.
- Steps: rules and tests first; settings replace the component state at `Writer.tsx:328` (hand that deletion to the Writer chain holder through the orchestrator).
- Acceptance check: UNIT(`src/editor/proseCheck.test.ts`) and E2E(`tests/my-prose.spec.ts tests/w9-prose-menu.spec.ts tests/writing-aids.spec.ts`) pass.
- Fail-first: the spec (switch a rule off, reload, it is still off; a word on the ignore list is not flagged) fails first.
- Stop and ask if: none expected.
- Default if unanswered: n/a.

#### MY41 -- Split a section at the cursor; merge with the next -- Sonnet
- Files: create `src/organization/splitMerge.ts`, `src/organization/splitMerge.test.ts`, `src/actions/defs/splitMerge.ts`, `tests/my-split-merge.spec.ts`.
- Interfaces: provides `splitEntry(project, entryId, pos, newTitle): Project` (text after `pos` moves to a new section placed after, in the same header; footnote references and comment anchors travel with their text) and `mergeEntries(project, firstId, secondId): Project` (second's content appended to the first, second removed, anchors shifted); actions `section.split` and `section.mergeNext`, both through `ctx.mutate` with a safety snapshot and Undo.
- Steps: pure functions and tests first, including a section with footnotes, comments, a table and an image on each side of the split.
- Acceptance check: UNIT(`src/organization/splitMerge.test.ts`) and E2E(`tests/my-split-merge.spec.ts tests/comments.spec.ts tests/footnotes.spec.ts`) pass.
- Fail-first: tests first.
- Stop and ask if: comment anchors cannot be re-based without `src/editor/commentAnchors.ts` changes beyond a helper.
- Default if unanswered: none -- must ask.

#### MY42 -- Links that open a project or a section -- Sonnet
- Files: create `src/native/links.ts` body, `src/app/overlays/LinkOpener.tsx`, `src/actions/defs/links.ts`, `src/native/links.test.ts`; modify `src-tauri/tauri.conf.json` (URL scheme in the bundle settings).
- Interfaces: provides the link form `personalword://open?project=<id>&section=<id>`; `parseLink(url)`; actions `project.copyLink`, `section.copyLink`; `LinkOpener` listens for `folio:open-link`, flushes saves, opens the project and section, and ignores anything that does not parse.
- Steps: parser and tests first; scheme registration; opener.
- Acceptance check: UNIT(`src/native/links.test.ts`) passes; the debug app compiles. Hand-test line: paste a copied link into Safari and the app opens that section.
- Fail-first: tests first.
- Stop and ask if: the scheme cannot be registered through `tauri.conf.json` alone.
- Default if unanswered: none -- must ask (it would mean a new package).

#### MY43 -- Storage health facts -- Haiku
- Files: modify `src-tauri/src/health.rs`, `src/native/health.ts`; create `src/app/HealthPopover.tsx`, `src/app/health.test.ts`.
- Interfaces: provides `project_health` working; `HealthPopover` (`{projectId: string; status: SaveStatus; anchor: DOMRect; onClose: () => void}`) with rows: last saved, storage check, safety copy from the last session, readable copy, last backup (from MY32's setting, "off" when none), "Show in Finder". MY55 mounts it on the "Saved" mark.
- Steps: Rust reads only; cargo test; component on `.panel` and `.row`.
- Acceptance check: CARGO(`health`) and UNIT(`src/app/health.test.ts`) pass.
- Fail-first: tests fail against the stub.
- Stop and ask if: none expected.
- Default if unanswered: n/a.

#### MY44 -- The small written defects -- Haiku, four workers by file area
Each line is one defect from `docs/limitations.md` (line in brackets). For each: read the entry, write a test that shows it, fix it, cite the test in the notes. A defect whose fix needs a chain file goes to that chain's holder through the orchestrator.
- MY44a, research: a pane left showing an alert when its PDF is removed (82); a PDF's size shown only in KB (83); "Cite here" focus landing in the Page field (43). Files: `src/research/PdfPane.tsx`, `src/research/SourceForm.tsx`, `src/research/CitationCard.tsx`, one new spec `tests/my-defects-research.spec.ts`.
- MY44b, editor: a citation placed after a block quote (74); comment anchors on identical passages (75). Files: `src/research/citationActions.ts`, `src/editor/commentAnchors.ts` and their tests.
- MY44c, saving: a passage restore overwritten while a save is in flight (80). Files: `src/save-queue.ts`, `src/save-queue.test.ts`; hand the `App.tsx` side to the App chain holder.
- MY44d, shell: the project-tabs toggle leaving the floating sidebar's top stale (44); the side ruler clipping 8 px at 150% (65). Files: `src/components/floating.ts`, `src/editor/side-ruler.css` and tests.
- Already assigned elsewhere: More menu (81) in MY12; footnote undo (71) in MY11; PDF table header row (72) in MY28; ruler minimum (54) in MY26; split divider line (56) in MY59.
- Left as they are by the owner's word: the two scroll rails in Read (36), the one-pixel counter shift, nothing lit in the sidebar on destination pages (35).
- Acceptance check: each sub-task's named tests pass and fail on the untouched tree.
- Fail-first: as above.
- Stop and ask if: a "defect" turns out to be a written decision in `docs/design-system.md`.
- Default if unanswered: leave it and report.

**Wave 1 gate** (Decision 16).

### Wave 2 -- second link of each chain, and what Wave 1 unblocks

#### MY45 -- History in its own file, with a time slider -- Sonnet -- After MY11 -- Chain: App
- Files: create `src/history/HistoryPanel.tsx`, `src/history/TimeSlider.tsx`, `src/history/history.css`, `src/history/timeSlider.test.ts`, `tests/my-history.spec.ts`; modify `src/App.tsx` (remove the versions aside at `:3320-3388`, `showVersions` and the restore handlers into the panel).
- Interfaces: provides `HistoryPanel` (reads `useAppContext()`); `nearestVersion(versions, at): Version`; a slider over the automatic saves, oldest to newest, with keyboard arrows; moving it shows that state read-only using `ReadDocument`; "Restore this" keeps today's safety snapshot and compare.
- Steps: 1. Move the panel out of `App.tsx` unchanged, specs green. 2. Add the slider above the two existing lists. 3. Loading a state is debounced 150 ms and the newest request wins.
- Acceptance check: UNIT(`src/history`) and E2E(`tests/my-history.spec.ts tests/revisions.spec.ts`) pass; `App.tsx` is shorter than before the task; BUDGET passes.
- Fail-first: the spec (make three saves, slide back, the earlier text shows, Restore brings it back and a "Before restoring" snapshot exists) fails first.
- Stop and ask if: loading a state can change the open project.
- Default if unanswered: none -- must ask.

#### MY46 -- Find and replace in a section -- Sonnet -- After MY12 -- Chain: Writer
- Files: create `src/editor/find.ts`, `src/editor/find.test.ts`, `src/editor/FindBar.tsx`, `src/editor/find.css`, `src/actions/defs/find.ts`, `tests/my-find.spec.ts`; modify `src/Writer.tsx` (register the plugin, mount the bar).
- Interfaces: provides a plugin with state `{query: string; caseSensitive: boolean; wholeWord: boolean; matches: {from: number; to: number}[]; current: number}` and commands `setFind`, `findNext`, `findPrevious`, `replaceCurrent(text)`, `replaceAll(text)`; matches drawn as decorations with a token colour and the current one stronger; actions `edit.find` (Cmd+F), `edit.findNext` (Cmd+G), `edit.findPrevious` (Shift+Cmd+G), `edit.replace` (Option+Cmd+F); `openFind(editor: Editor, query?: string): void` exported from `src/editor/find.ts`, which MY48 and MY57 call with `ctx.editor` after selecting a section.
- Steps: plugin and tests first (matches across marks, inside tables and footnote-free text; replace keeps marks of the first replaced character; replace all is one undo step); bar on `.bar-compact`; Escape closes and returns focus.
- Acceptance check: UNIT(`src/editor/find.test.ts`) and E2E(`tests/my-find.spec.ts tests/writing.spec.ts tests/hover-emphasis.spec.ts`) pass; BUDGET passes.
- Fail-first: tests first.
- Stop and ask if: Cmd+G or Cmd+F is taken by the web view in the built app.
- Default if unanswered: keep the actions without default keys and report.

#### MY47 -- Select several sidebar rows -- Sonnet -- After MY13 -- Chain: Sidebar
- Files: create `src/organization/selection.ts`, `src/organization/selection.test.ts`, `tests/my-multiselect-sidebar.spec.ts`; modify `src/components/ProjectSidebar.tsx`.
- Interfaces: provides `toggle(sel, id)`, `range(sel, ids, from, to)`; Shift-click selects a range within one header, Shift+Cmd-click adds or removes one row (Cmd-click alone still opens beside); selected rows are marked by weight and colour and `aria-selected`; the row menu on a selection offers "Move to" and "Delete n sections" (one safety snapshot, one Undo); dragging a selected row moves the whole selection; Escape clears.
- Steps: pure selection and tests first; then the sidebar.
- Acceptance check: UNIT(`src/organization/selection.test.ts`) and E2E(`tests/my-multiselect-sidebar.spec.ts tests/sidebar-selection.spec.ts tests/w9-open-beside.spec.ts tests/drag-reorder.spec.ts`) pass.
- Fail-first: the spec fails first.
- Stop and ask if: marking a selection needs a fill.
- Default if unanswered: none -- must ask (checklist line 4).

#### MY48 -- Put Trash, search results and peek on the Projects page -- Sonnet -- After MY14, MY20, MY22, MY23 -- Chain: Projects
- Files: modify `src/components/ProjectLibrary.tsx`, `src/library/Outline.tsx`; create `tests/my-projects-extras.spec.ts`; modify `tests/housekeeping.spec.ts` (delete flow).
- Interfaces: uses `Trash`, `SearchResults`, `Peek`, `project.delete`. Provides: a "Trash" row under the list, shown when the Trash is not empty, opening the Trash view; the row's delete control runs `project.delete` (no dialog); the search box shows title matches as today and, below them, "In the text" results from `SearchResults`, a click opening that section with the find bar holding the query when MY46 has landed; Space on a focused project row opens `Peek`.
- Steps: mount the three; remove the delete `ChoiceDialog` path for projects.
- Acceptance check: E2E(`tests/my-projects-extras.spec.ts tests/housekeeping.spec.ts tests/ob-outline.spec.ts tests/w9-projects-page.spec.ts`) passes; BUDGET passes; screenshots in the notes.
- Fail-first: the spec (delete, Undo; delete, open Trash, Restore; search a word that is only in body text; Space peeks) fails first.
- Stop and ask if: none expected.
- Default if unanswered: n/a.

#### MY49 -- Put the research additions in the research panel -- Sonnet -- After MY33, MY34, MY35, MY36
- Files: modify `src/research/ResearchPanel.tsx`, `src/research/SourceForm.tsx`, `src/export/exportActions.ts`, `src/import/dropImport.ts` (accepted extensions; keep in step with `src-tauri/src/dropped.rs:8` through the orchestrator); create `tests/my-research.spec.ts`.
- Interfaces: uses MY33 to MY36. Provides: a third tab "From this folder" beside Sources and Notes; "Import file" accepting `.ris`, `.enw`, `.xml` into the existing review screen; attaching a PDF to a new source pre-fills empty fields from `pdfDetails` and offers the DOI lookup; a website source shows "Saved copy" with its date and opens `PageCopyView`; export runs `citationCheck` first and shows `CitationCheckPanel` when it finds anything.
- Steps: wire each; no new spacing.
- Acceptance check: E2E(`tests/my-research.spec.ts tests/research.spec.ts tests/research-library.spec.ts tests/research-pdf.spec.ts tests/hs1-export-menu.spec.ts`) passes; BUDGET passes.
- Fail-first: the spec fails first.
- Stop and ask if: the check would block an export with no way through.
- Default if unanswered: "Export anyway" is always offered.

#### MY50 -- Bring Read, Markdown, plain text and Word import up to date -- Sonnet -- After MY24, MY25, MY27, MY28, MY29
- Files: modify `src/components/ReadDocument.tsx`, `src/export/textExport.ts`, `src/export/markdownBundle.ts`, `src/import/docxImport.ts`, their tests.
- Interfaces: Read shows text colour, highlight, justified text, merged cells, column widths, captions, endnotes and the contents list; Markdown and plain text flatten what they cannot express (colour dropped, merged cells repeated into each covered cell, caption as a line under the image) without failing; Word import maps run colour, highlight, cell spans, widths and captions.
- Steps: one concern at a time, test first.
- Acceptance check: UNIT(`src/components/ReadDocument.test.ts src/export src/import`) and E2E(`tests/markdown-roundtrip.spec.ts tests/import.spec.ts`) pass.
- Fail-first: tests first.
- Stop and ask if: a Markdown round trip loses text.
- Default if unanswered: none -- must ask.

#### MY51 -- Page footer text, "page X of Y", roman numerals -- Sonnet -- After MY25, MY26, MY31
- Files: create `src/settings/defs/pageNumbers.ts`, `tests/my-page-footer.spec.ts`; modify `src/export/pageLabel.ts`, `src/export/pageLabel.test.ts`, `src/export/pdf/labels.ts`, `src/export/pdf/index.ts` (the total page count only), `src/export/docx/page.ts`, `src/editor/pagination.ts` (page label only).
- Interfaces: provides project settings `pageFooterText` (up to 60 characters, default empty), `pageNumberStyle` (default `"n"`), `frontMatterEnd` (default unset; chosen from the project's sections as "Body starts at"); pages before that section are numbered i, ii, iii and the body restarts at 1; `pageLabel(...)` returns header and footer strings for a page.
- Steps: label logic and tests first; PDF; Word (a section break with its own number format at the body start); page view label.
- Acceptance check: UNIT(`src/export/pageLabel.test.ts src/export`) passes with snapshots unchanged at the defaults; E2E(`tests/my-page-footer.spec.ts tests/hs8-page-numbers.spec.ts tests/sb-page-header.spec.ts`) passes.
- Fail-first: tests first.
- Stop and ask if: "of Y" needs a second layout pass that conflicts with MY25's passes.
- Default if unanswered: share MY25's pass count; ask the orchestrator to schedule the `pdf/index.ts` edit.

#### MY52 -- Long footnotes continue onto the next PDF page -- Sonnet -- After MY27
- Files: modify `src/export/pdf/notes.ts`, its tests; create `src/export/pdf/notes.split.test.ts`.
- Interfaces: a footnote taller than the space left continues at the foot of the next page under a short rule; the "too long" error at the old `pdf.ts:474-476` remains only for a note taller than three pages.
- Steps: split by lines; keep at least two lines on each side; tests first with a 900-word note.
- Acceptance check: UNIT(`src/export`) passes with snapshots unchanged for documents whose notes fit.
- Fail-first: the new test fails with today's error.
- Stop and ask if: body text and a continued note compete for the same page so layout does not settle.
- Default if unanswered: give the continued note priority and report.

#### MY53 -- Language views -- Sonnet -- After MY40
- Files: create `src/editor/languageViews.ts`, `src/editor/languageViews.test.ts`, `src/components/LanguageViews.tsx`, `tests/my-language-views.spec.ts`; modify `src/derived/prose.worker.ts`, `src/toolbar/groups/aids.tsx`.
- Interfaces: provides `wordFrequency(text, ignore): {word: string; count: number}[]` (top 30, stop words out), `repeatedPhrases(text): {phrase: string; count: number}[]` (two to four words, three or more times), `sentenceLengths(text): number[]`; the Prose check panel gains two tabs, "Checks" (today's list) and "Views" (the three views; the sentence strip is a row of bars, a click selecting that sentence).
- Steps: pure functions and tests first; computed in the worker for the open section.
- Acceptance check: UNIT(`src/editor/languageViews.test.ts`) and E2E(`tests/my-language-views.spec.ts tests/w9-prose-menu.spec.ts`) pass; BUDGET passes.
- Fail-first: tests first.
- Stop and ask if: the bars need a fill (they are data, not a control: use the muted token and note it under checklist line 4).
- Default if unanswered: muted token.

#### MY54 -- Open Recent, recent projects on the Dock icon, window position -- Sonnet -- After MY16
- Files: create `src/app/recent.ts`, `src/app/recent.test.ts`, `src/app/overlays/WindowState.tsx`; modify `src/actions/menuModel.ts`, `src-tauri/src/menu.rs`, `src-tauri/capabilities/default.json` (through the orchestrator).
- Interfaces: provides `recentProjects(): {id: string; title: string}[]` (last eight opened, in `sessionState`); File > Open Recent with "Clear Menu"; the same list as the Dock icon's menu; the window reopens at its last size and position when that position is still on a screen.
- Steps: recent list and tests; menu; Dock menu through the menu file; window state saved on move and resize (debounced) and applied before the window shows.
- Acceptance check: UNIT(`src/app/recent.test.ts src/actions/menuModel.test.ts`) and CARGO(`menu`) pass; the debug app compiles. Hand-test lines for all three.
- Fail-first: tests first.
- Stop and ask if: the Dock menu cannot be set with the crates already locked.
- Default if unanswered: ship Open Recent and window position; report the Dock list as not done.

**Wave 2 gate** (Decision 16).

### Wave 3 -- third link of each chain

#### MY55 -- Footer of your choice, health popover, start where you stopped -- Sonnet -- After MY45, MY43 -- Chain: App
- Files: create `src/settings/defs/footer.ts`, `src/settings/defs/launch.ts`, `src/app/resume.ts`, `src/app/resume.test.ts`, `tests/my-shell.spec.ts`; modify `src/App.tsx` (footer props near `:1911` and `:3176`, the save mark at `:2624`, the launch path near `:293-309` and `:797`), `src/components/PaneFooter.tsx`, `src/components/pane-footer.css`.
- Interfaces: provides app setting `footer.items: ("words" | "characters" | "selection" | "pages" | "readingTime" | "session" | "goal")[]` (default = what shows today); the footer shows the chosen items in order, selection count only while text is selected, reading time at 250 words a minute; clicking the "Saved" mark opens `HealthPopover`; app setting `launch: "projects" | "tabs" | "resume"` replacing the restore-tabs checkbox with the same stored key for its first two values, `"resume"` reopening the last project, section, caret and scroll (`resume.ts`).
- Steps: each of the three with its test first.
- Acceptance check: UNIT(`src/app/resume.test.ts`) and E2E(`tests/my-shell.spec.ts tests/my-defaults.spec.ts tests/layout-invariants.spec.ts`) pass; BUDGET passes with `pane-footer.css` equal or lower.
- Fail-first: the spec fails first.
- Stop and ask if: the launch setting cannot keep `personal-word.restoreTabs` readable by an older build.
- Default if unanswered: none -- must ask.

#### MY56 -- The writing surface: caret, selection, current line, line length, paragraph look -- Sonnet -- After MY46, MY39 -- Chain: Writer
- Files: create `src/settings/defs/surface.ts`, `src/editor/currentLine.ts`, `src/editor/currentLine.test.ts`, `tests/my-surface.spec.ts`; modify `src/editor/editor.css`, `src/Writer.tsx`.
- Interfaces: provides app settings `caret.colour` (default = today), `caret.width: 1 | 2 | 3`, `caret.blink: boolean` (default true), `selection.colour` (default = today), `currentLine: boolean` (default false; a faint tint on the block holding the caret, by decoration); project setting `pageLayout.lineLength` for continuous view (default unset = today's width; 50 to 110 characters); on screen, `paragraphLook` and `hyphenate` (MY31's settings) change the editor's paragraph rules.
- Steps: each rule replaces the declaration it changes in `editor.css` with a variable whose fallback is today's value; no second declaration.
- Acceptance check: UNIT(`src/editor/currentLine.test.ts`) and E2E(`tests/my-surface.spec.ts tests/my-defaults.spec.ts tests/writing.spec.ts tests/layout-invariants.spec.ts`) pass; BUDGET passes with `editor.css` equal or lower; light and dark screenshots in the notes.
- Fail-first: the spec fails first.
- Stop and ask if: a wider caret needs a drawn caret in place of the native one.
- Default if unanswered: offer colour and blink only; report.

#### MY57 -- Find and replace across the project -- Sonnet -- After MY47, MY46 -- Chain: Sidebar
- Files: create `src/organization/replaceAll.ts`, `src/organization/replaceAll.test.ts`, `tests/my-find-project.spec.ts`; modify `src/components/ProjectSidebar.tsx` (the "Find in project" block near `:1201`).
- Interfaces: provides `findInProject(project, query, opts): {entryId: string; count: number; snippets: string[]}[]`; `replaceInProject(project, query, replacement, opts): {project: Project; replaced: number}` editing each entry's document while keeping marks; the sidebar's find box lists sections with counts and a snippet, a click opening the section with the find bar holding the query; "Replace in project..." takes a safety snapshot, replaces, and shows "Replaced n" with Undo.
- Steps: pure functions and tests first (never touches footnote records' citation text, source data, or titles unless "Titles too" is ticked).
- Acceptance check: UNIT(`src/organization/replaceAll.test.ts`) and E2E(`tests/my-find-project.spec.ts tests/sidebar-search.spec.ts`) pass.
- Fail-first: tests first.
- Stop and ask if: an entry's stored text and its document can disagree after a replace.
- Default if unanswered: none -- must ask (Preserve writing).

#### MY58 -- Select several rows on the Projects page -- Sonnet -- After MY48 -- Chain: Projects
- Files: modify `src/components/ProjectLibrary.tsx`, `src/library/Outline.tsx`, `src/library/useLibraryDrag.ts`; create `tests/my-multiselect-projects.spec.ts`.
- Interfaces: uses `src/organization/selection.ts` (MY47). Cmd-click toggles a row, Shift-click selects a range; the row menu on a selection offers "Move to folder" and "Move n to Trash" (one notice, one Undo); dragging a selected row moves the selection; Escape clears.
- Steps: selection state in the page; menus; drag.
- Acceptance check: E2E(`tests/my-multiselect-projects.spec.ts tests/ob-drag.spec.ts tests/ob-pins.spec.ts tests/fb-folders.spec.ts`) passes.
- Fail-first: the spec fails first.
- Stop and ask if: marking a selection needs a fill.
- Default if unanswered: none -- must ask.

**Wave 3 gate** (Decision 16).

### Wave 4 -- last piece, documents, proof

#### MY59 -- A third pane -- Sonnet -- After MY55 -- Chain: App
- Files: modify `src/split.ts`, `src/split.test.ts`, `src/App.tsx`, `src/components/SplitDivider.tsx`, `src/components/PaneFooter.tsx`, `src/styles.css` (the `.split-panes` rules at `:825-885` only; the orchestrator confirms MY17 is done), `tests/split-view.spec.ts`; create `tests/my-third-pane.spec.ts`.
- Interfaces: `Split` becomes `{panes: PaneContent[]; focused: number; ratios: number[]}` with two or three panes; a stored two-pane split (`{left, right, focused}`) is read into the new shape and the global ratio key still seeds the first divider; "Open beside" on a row while two panes are open adds a third; each pane has its own close button; closing leaves the others; the toolbar follows the focused pane; under 1,100 px of width a third pane is refused with a notice.
- Steps: model and tests first, including reading every shape `readSplit` accepts today; then every two-pane assumption listed in Context ("Panes"). Also fix the split divider line staying lit after hover (`docs/limitations.md:56`).
- Acceptance check: UNIT(`src/split.test.ts`) and E2E(`tests/my-third-pane.spec.ts tests/split-view.spec.ts tests/w9-open-beside.spec.ts tests/sidebar-selection.spec.ts tests/my-defaults.spec.ts`) pass; BUDGET passes.
- Fail-first: tests first.
- Stop and ask if: undo history or scroll position of the first pane cannot be kept when a third opens (the README promises steady panes).
- Default if unanswered: none -- must ask.

#### MY60 -- Documents -- Haiku -- After every feature task
- Files: modify `README.md`, `docs/user-guide.md`, `docs/limitations.md`, `docs/changelog.md`, `docs/architecture.md`, `docs/design-system.md` (new written exceptions only), `docs/validation.md`.
- Steps: 1. README: add "Built with AI, not for AI." near the top; change "The only time it reaches the internet is a citation lookup" to name the two user-started calls (citation lookup; Check for updates when pressed); update Features and "What it isn't" from the workers' notes. 2. User guide: one short section per new feature. 3. Limitations: remove the fixed defects, add every limit recorded in a task's notes (Chromium-only checks, PDF without hyphenation, fonts that cannot embed, and so on). 4. Changelog under the next version heading. 5. Architecture: the five lists and the native file layout.
- Acceptance check: `grep -n "Built with AI, not for AI." README.md` finds one line; every feature named in Definition of done appears in `docs/user-guide.md` (a checklist in the notes).
- Fail-first: n/a: documents.
- Stop and ask if: a note records behaviour that contradicts Definition of done.
- Default if unanswered: report it to the orchestrator; do not paper over it.

#### MY61 -- Prove it, rebuild, hand over -- orchestrator with one Opus reviewer
- Files: create `docs/agent-work/2026-12-01-make-it-yours/VALIDATION.md`, `docs/agent-work/2026-12-01-make-it-yours/HANDTEST.md`; modify `HANDOFF.md`.
- Steps: run Validation below in order; write results with command output; write the hand-test sheet (one numbered line per Definition-of-done bullet and every "Hand-test line" in the tasks, each saying where to click and what to see); update `HANDOFF.md` with status CLAIMED.
- Acceptance check: `VALIDATION.md` shows every step passed or names the failure; `HANDTEST.md` exists; the app bundle path and its sha256 are in `HANDOFF.md`.
- Fail-first: n/a.
- Stop and ask if: any Validation step fails after one repair attempt.
- Default if unanswered: none -- must ask.

## Validation (after all tasks, in order)
1. `npx tsc -b` -> no errors.
2. `npm test` -> all pass; UNIT(`src/layoutPrimitives.test.ts src/designTokens.test.ts src/hoverEmphasis.test.ts src/motion.test.ts`) called out separately.
3. CARGO with no filter -> all pass.
4. `npm run build`, then the full browser suite at three workers against the built app; each failure re-run alone; compare with `BASELINE.md`.
5. Size checks: `wc -l src/App.tsx src/Writer.tsx` both under their base counts; `git diff 90a0955 -- package.json src-tauri/Cargo.toml` shows no new package or crate (feature flags only); every number in `src/layoutBudget.json` is equal to or below its value at `90a0955`.
6. `grep -rn "remove_dir_all" src-tauri/src` -> nothing outside tests.
7. Opus eyes-on review of light and dark screenshots of: every Settings tab, each built-in look, the Projects page with custom columns, Trash, search results and a peek, the customise-toolbar block, the selection bar, the find bar, three panes, the history slider.
8. `touch src-tauri/src/lib.rs && npm run tauri build` -> `src-tauri/target/release/bundle/macos/Personal Word.app`; record its sha256; do not launch. Keep the previous owner-tested build.
9. Native checks (menu bar, Dock icon, Dock list, window position, links, Trash hand-over, Learn Spelling) only with the owner's go and the owner's screen; otherwise they stay on the hand-test sheet.

## Risks and rollback
- **Rollback point.** A local commit at each wave gate (the owner agreed on 2026-12-01). A commit is a saved copy of the code at that moment, so a wave that goes wrong can be undone by going back to the one before it. Nothing is pushed until the owner says so.
- **The cuts in Wave 0** (MY03, MY05, MY07, MY10) move a lot of working code. Guard: MY01's defaults spec and export snapshots, plus the existing suites, run before and after each. If a cut cannot stay green it is reverted to the last gate and re-planned smaller.
- **Stored writing.** New fields are additive; MY06's cargo tests prove they survive every save path before any feature uses them. MY28 lets projects hold merged cells that the previous build would refuse to save: recorded in the changelog.
- **Deleting.** The app still never erases a project folder; the Trash hands folders to the Mac's Trash. Backups prune only folders this feature made.
- **One hand test at the end** means WebKit-only faults surface late. Mitigation: every UI task's notes list what to look at; MY61 gathers them.
- **Size.** About 60 tasks. The chains bound the wall-clock time: four waves after the groundwork.
- **Unknowns** in Context can each remove a small piece (system accent, Dock list, Word endnotes, link scheme). Each has a default that ships the rest.

## Open questions for the user
None block approval. Decisions the architect took that the owner may want to change (all stated in the chat summary): Print opens the PDF in Preview; the Projects page sorts and filters by a column but does not group; the headings list does not fold text; focus offers paragraph and sentence, not line; language views leave out parts of speech; a multi-selection can be moved or deleted, not exported; hyphenation is on screen and in Word, not PDF; the Shortcuts app is reached through links; four built-in looks named Paper, Sepia, Night and High contrast; backups keep the 10 newest per project.

## Notes for the implementer (traps, things NOT to do)
- Read `docs/design-system.md` "Before you touch the interface" before any CSS. If a layout looks wrong, the fix is a primitive, never a number.
- Do not edit a chain file you do not hold, `src/styles.css`, `src/layoutBudget.json`, `Cargo.toml`, `package.json`, `AGENTS.md` or `lib.rs` (after MY06). Ask the orchestrator.
- Do not rename a storage key, a native event or a class a spec uses. Do not migrate stored values; read the old shape forever.
- Do not add a setting without a default equal to today, or an action without putting it in `src/actions/defs/`.
- Every build and every Playwright run takes the serial lock and releases it, even on failure. Use `--output test-results/<task>` so parallel runs do not collide.
- Tests pass against the built app (`PLAYWRIGHT_PREVIEW=1`), not only the dev server. A `-g` filter applies to every spec named in the command.
- Never open the owner's real projects or app-data folder. Never run `git stash`, `checkout`, `reset` or `clean`. Workers do not commit.
- Do not launch the app or run native-smoke. Say CLAIMED, never VERIFIED.
- If the plan and the code disagree, do not pick one silently and do not stop cold: write the difference down, message the orchestrator, keep going on what it does not touch, and follow the Opus reviewer's ruling (Decision 18).
