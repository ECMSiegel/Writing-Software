# Two old tests failing in several workers' runs, with no card owning them

Written by w1d-opus-d, 2026-12-15 (about 05:40 EST). Found from `git diff`, the card notes and the existing run logs; no slot run was used for this.

## (a) tests/sidebar-context-menu.spec.ts:342 "Delete source closes a pane showing that source's PDF"

Symptom (log `node_modules/.cache/personal-word-beta/v7/KB-5-logs/e2e-2.log`, 04:22 EST):

```
  1) tests/sidebar-context-menu.spec.ts:342:1 › Delete source closes a pane showing that source's PDF
    Error: expect(locator).toHaveCount(expected) failed
    Locator:  locator('.sidebar [data-group="research"] .entry-row')
    Expected: 6
    Received: 5
    > 66 |   await expect(page.locator('.sidebar [data-group="research"] .entry-row')).toHaveCount(6);
        at seedResearch (tests/sidebar-context-menu.spec.ts:66:77)
```

The page snapshot (`v7/KB-5/sidebar-context-menu-Delet-412d3-e-showing-that-source-s-PDF/error-context.md`) shows the five rows Bibliography, "Ames -- Alpha source (2020)", "Barr -- Beta source (2021)", "Note one", "Note two": the missing row is **alpha.pdf**. No error banner; the save status reads "Saved". So the PDF was attached and then lost, or never written.

**Not a Wave 1 edit. It is older than 0.7.0.** The same failure, word for word (`Expected: 6`, `Received: 5`, at `seedResearch` line 66), is in `node_modules/.cache/personal-word-beta/v6/w1-mid2-logs/e2e.log` (Dec 10, 14:50, 0.6.0 batch 2). The 0.6.0 coordinator log has it: "`tests/sidebar-context-menu.spec.ts:342`, which passed 3 of 3 alone and joined the busy-Mac list" (`docs/agent-work/2026-12-09-0.6.0/COORDINATOR-LOG.md`, and `BATCH-FACTS.md` line 25 lists it among the busy-Mac flakes). In 0.7.0 it passed in every logged run (W0-B, GATE-0, MN-7 at 04:06, KB-5's first run at 04:15) except KB-5's second run at 04:22, where the test took 7.8 s against the usual 2 to 5 s: a busy Mac. In that same run the two other tests using the same `seedResearch` (:276 and :313) passed. (MN-14's 05:13 run also fails :342, but at a different step, a missing "Open beside" menu item, together with 12 other menu tests: that is MN-14's own menu work in progress, not this failure.)

**Cause (inferred from the code, not reproduced):** a lost update between the PDF attach and the next Research-panel edit.
- `seedResearch` sets the PDF file on Alpha and at once switches to Notes and adds two notes. It does not wait for the attach to finish. (`tests/pv-project-search.spec.ts`'s `addSource` does wait: `await expect(source.getByText(fileName, { exact: true })).toBeVisible()`.)
- The attach is async (`attachPdfWithDetails` in `src/research/ResearchPanel.tsx` reads the details, then `attachPdf` in `src/app/pdfUploads.ts` hashes and stages the PDF) and ends in `mutate((p) => ...)`, which builds on `current.current`, so it lands correctly.
- But the panel's edits are whole-object writes from the props of the last render: `addNote` is `onChange({ ...data, notes: [...] })` and `patchNote` is `onChange(patchResearchNote(data, ...))`, and `ResearchAside`'s `onChange` does `mutate((p) => ({ ...p, research }))`, replacing the whole `research`. If the attach's `mutate` lands after the panel's last render and before the next click or fill is handled (React has not yet re-rendered the panel with the new `data`), that click writes back a `research` without the PDF. The attach is lost and the sidebar shows five rows. On a busy Mac the attach is slower and the renders later, so the window is hit more often.

**Proposed fix (the test; `tests/sidebar-context-menu.spec.ts` is held by T883 MN-14, w1d-sonnet-d, so I did not edit it):** in `seedResearch`, right after the `setInputFiles` for `alpha.pdf`, add

```ts
  await expect(alpha.getByText("alpha.pdf", { exact: true })).toBeVisible();
```

(the same wait `pv-project-search` uses), so the notes are added only once the attach is in the project. Whoever holds the file next (MN-14, or the coordinator after MN-14 is approved) can make it. To show it bites: the fail-first is the existing flake, so the proof is repeats under load (for example `--repeat-each 10` of :342 with the second slot busy) before and after.

**Product note for the owner (not fixed, inferred):** the same lost update can in principle hit a person who adds or types a research note in the same instant an attach finishes (within one frame). It is very unlikely by hand. A real fix would make the panel's writes build on the latest research (`mutate((p) => ({ ...p, research: change(p.research) }))` instead of a whole object), which touches `src/research/ResearchPanel.tsx` (held by T829 FX-8) and `src/app/ResearchAside.tsx`: a card of its own if the owner wants it.

## (b) tests/split-view.spec.ts:55 "split view: Tab reaches both dividers before the left pane"

Symptom (log `v7/KB-9-logs/repair-e2e-4.log`, 00:52 EST; KB-9 notes line 56): "expected 3 `.split-pane`, got 2, in the three-pane setup".

**Which edit, which card:** the case is new. It and `prepareDividerTabOrder` were added to `tests/split-view.spec.ts` by **KB-13 (T854)**, worker agent-c321, 05:17 to 05:29 UTC (file time 00:20 EST), with the product change in `src/app/EditorArea.tsx` and `src/components/SplitDivider.tsx` (dividers first in the DOM, flex `order` keeps the drawing). KB-13's notes say E2E was never run ("NOT RUN: E2E ... EPERM"); the task was handed off and is `available`, so the file showed as unowned. KB-9 only ran the spec as part of its own acceptance.

**Cause:** the fixture, not the product. `split-view.spec.ts`'s `beforeEach` sets 1440 x 900 with the sidebar pinned. At that size the app refuses a third pane by design ("A third pane needs at least 420 px for each pane."; `tests/my-third-pane.spec.ts` "a third pane is refused when any pane would be under 420 px" asserts exactly that at 1440 with the sidebar open, and that spec's own fixtures use 1800 x 900). So the third Cmd-click is refused, two panes stay, and `toHaveCount(3)` fails. This would fail on any tree.

**Fix made (the file is held by nobody):** in `prepareDividerTabOrder`, before `page.goto("/")`:

```ts
  // A third pane needs 420 px per pane (tests/my-third-pane.spec.ts): at this file's 1440 with the sidebar pinned it is refused.
  if (paneCount === 3) await page.setViewportSize({ width: 1800, height: 900 });
```

Test type check (brief rule 35) on `tests/split-view.spec.ts`: the only error is `tests/split-view.spec.ts(847,107): error TS6133: 'testInfo' is declared but its value is never read.`, which is the footer test's unused `testInfo`, present at HEAD too (HEAD line 811); not this edit.

Not run: whether KB-13's change then really puts both dividers before the left pane at three panes is KB-13's acceptance run (`E2E(tests/split-view.spec.ts tests/my-third-pane.spec.ts tests/sidebar-selection.spec.ts)`), still owed by whoever takes T854. This edit sits inside KB-13's diff of `tests/split-view.spec.ts`; its reviewer should read it as this note's.

**Result (06:26 EST, I took T854 KB-13 and ran its acceptance, log `v7/KB-13-logs/e2e.log`):** `✓ tests/split-view.spec.ts:58:1 › split view: Tab reaches both dividers before the left pane (4.0s)` (the case moved to line 58 with the 1800 line). On a copy with HEAD's EditorArea.tsx and SplitDivider.tsx it fails at the divider (`> 62 | await expect(leftDivider).toBeFocused();`, Received: inactive), so it now tests KB-13's change and not the fixture. T854 is in review.

## (c) tests/my-images.spec.ts:434 "Edit alt text... from the palette changes the alt of the selected picture, one undo step, Escape changes nothing"

Added by the coordinator at 06:07 EST. Found from the code and the existing logs (`v7/KB-12-logs/exp2.log`, `v7/FX-21-logs/run*.log`); no slot run.

**Which card:** the case is new; it is **FX-21's (T842, w1d-sonnet-d, in progress)**, which holds `tests/my-images.spec.ts`, `src/editor/FormatBar.tsx` (where the alt edit is committed) and `src/actions/defs/imageAlt.ts`. Neither FX-20 nor FX-7 nor KB-12 causes it.

**What the logs show.** The spec's own diagnostic lines (KB-12's experiment run, `exp2.log`, with KB-12's Escape binding removed):
```
DIAG before undo {"events":1,"canUndo":true,"text":"Before the picture."}
DIAG after undo {"events":0,"canUndo":false,"text":""}
```
Before Cmd+Z the editor's own history holds **one** event; one Undo empties it and takes the typed text "Before the picture." away with the picture. So Cmd+Z went to the editor's history (not the project's undo stack, which would have left the typing), and that one history event held everything the test did: the typing, the picture's insertion, its alt "Old", the caption typing and the alt change to "New".

**Cause (inferred from the code, strong):** ProseMirror's history folds a transaction into the previous undo step when it comes within `newGroupDelay` (500 ms, Tiptap's default; the app does not change it) of the previous one and touches the same place. Playwright drives every step of this test faster than that, and each edit touches the picture's position (the insertion sits at the end of the typed text; the caption and alt changes are attribute changes on the same node). The alt commit, `handleCommitImage`'s `editingAlt` branch in `src/editor/FormatBar.tsx` (`editor.chain().focus().updateAttributes("image", { alt: altText.trim() }).run()`), does not start an undo step of its own, so it joins that one step. The app already has the pattern for a command that must be its own step: `ownUndoStep` in `src/actions/defs/format.ts` (`closeHistory(tr)`, "MY46b"), also used by Find's Replace and table paste. A person could hit the same thing by committing the alt within half a second of typing the caption, so this is a small product fault the test exposed, not only test timing.

**Proposed fix (FX-21's file, not edited by me):** in `FormatBar.tsx`'s alt-edit commit,
```ts
import { closeHistory } from "@tiptap/pm/history";
...
editor.chain().focus().command(({ tr }) => { closeHistory(tr); return true; })
  .updateAttributes("image", { alt: altText.trim() }).run();
```
so "Edit alt text..." is always one undo step. Then the DIAG lines can come out of the spec. Proof that it bites: the case as it stands fails on today's tree (above) and should pass with the fix; to show the cause rather than the cure, the "before undo" history count should read 2 events.

## (d) tests/editor-toolbar.spec.ts:204, :236, :428 (the More formatting rows)

Added by the coordinator at 06:25 EST. Found from the logs (`v7/MN-15-logs/e2e2.log`, `v7/HS-2-logs/r3.log`, `v7/FX-21-logs/run.log`: the same three fail in all three) and their page snapshots; no slot run.

**Which card: WS-1's sidebar tuck (T939, approved); the spec belongs to WS-17 (T940, w1d-opus-a), whose Acceptance list names `tests/editor-toolbar.spec.ts`. Not MN-1, not FX-21.** The product is right (as WS-1 decided); the test's window sizes are out of date.
```
  1) tests/editor-toolbar.spec.ts:204:1 › More lists labelled rows with shortcut hints and emphasizes the hovered row
    Locator: getByRole('dialog', { name: 'More formatting' }).getByRole('button', { name: 'Bold (⌘B)', exact: true }).locator('.toolbar-label')
    Error: element(s) not found
  2) tests/editor-toolbar.spec.ts:236:1 › a Bold row in More toggles bold
    - waiting for getByRole('dialog', { name: 'More formatting' }).getByRole('button', { name: 'Bold (⌘B)', exact: true })
  3) tests/editor-toolbar.spec.ts:428:1 › format bar dropdowns held in More draw no border at a narrow width
    Locator: getByRole('dialog', { name: 'More formatting' }).getByRole('button', { name: 'Editor zoom', exact: true })
    Error: element(s) not found
```
The cases set a 520 px (and 460 px) window so that Bold, and the zoom, style and font boxes, fold into More; their comment says "the bar is 250 px wide at 520", i.e. the window less the 270 px sidebar. The failing page snapshot (`MN-15/editor-toolbar-More-lists--3f035-.../error-context.md`) has no "Project sidebar" at all: WS-1 tucks the sidebar below about 996 px with no panel open (PLAN-WS, WS-1 text), so the bar now gets the whole 520 px and Bold, Italic, Underline and Strikethrough sit on the bar (`button "Bold (⌘B)"` is in the toolbar, not in the dialog); at 460 the zoom box stays on the bar too.

**Proposed fix (WS-17's, not made here):** the cases need the bar as narrow as it was (about 250 px at 520, 190 px at 460). A window that narrow with the sidebar tucked is smaller than the app supports, so keep the sidebar in these cases (if WS-1 gives a way to hold it shown) or size the window from the bar's measured width so the same items fold, and update the TB-4 comments. Told w1d-opus-a.

## (e) tests/pv-policy.spec.ts (c) :75 and (e) :159

Added by the coordinator at 06:25 EST. Found from `v7/PD-7-logs/e2e.log` (Dec 15 06:21, the only run since Dec 14 16:19) and its page snapshots. History from every log in `v7/`:
```
14 14:44 FX-1-logs/e2e-pass.log:  ✓ (c) :75; ✘ (e) :159   (before FX-1's last test edit)
14 14:45 FX-1-logs/wk-pass.log:   ✓ (c) :75; ✓ (e) :159
14 15:10 FX-1-logs/e2e-pass2.log: ✓ (c) :75; ✓ (e) :159
14 16:19 FX-17-logs/e2e-pass.log: ✓ (c) :75; ✓ (e) :159
15 06:21 PD-7-logs/e2e.log:       ✘ (c) :75; ✘ (e) :159
```
**(c), cause: WS-1's sidebar tuck; the test is wrong, the product is right.** The failure:
```
    Locator:  getByRole('button', { name: /highlight/i })
    Expected: 0
    Received: 1
    > 84 |   await expect(page.getByRole("button", { name: /highlight/i })).toHaveCount(0);
```
The one button found is the formatting bar's `button "Text colour and highlight"` (page snapshot, the Formatting toolbar), not a PDF tool. At the default 1280 x 720 window a PDF beside one writing pane now tucks the sidebar (WS-1: `button "Show sidebar"` in the snapshot, no "Project sidebar"), so the bar is wide enough to show that button instead of folding it into More, and the test's page-wide `/highlight/i` finds it. The case means the PDF's own text tools. **Fix made (the file is held by no card):** the four "no text tools" checks look inside the PDF's pane (`getByRole("region", { name: "Right pane" })`, which holds the frame, checked first).

**(e), cause: a test that acts before the editor has read its click (the 0.6.0 follow-up 3 class); the product is right as far as these logs show.** The failure:
```
    Locator:  getByRole('textbox', { name: 'Writing editor', exact: true }).locator('figure.doc-image')
    Expected: 2
    Received: 1
    > 220 |   await expect(editor.locator("figure.doc-image")).toHaveCount(2);
```
and the editor at the end (page snapshot): `paragraph: Before the pictures.`, `paragraph: And after.`, `figure: img "Blue picture"`. The red picture is gone and " And after." is a paragraph of its own where it stood: the typing replaced the still-selected first picture. So the click on the first paragraph (line 215) did not move the editor's selection before End and the typing. The sidebar was shown in this case, so it is not the tuck. `tests/editor-sync.ts` explains this exact mechanism: on focus ProseMirror sets a 20 ms timer that puts its own selection (here the picture) back on the page, undoing a click made as the editor took focus (the alt box had focus just before); on a loaded machine the keys arrive first. It passed three times on Dec 14 and failed once under today's load. No product file between those runs changes that step (FX-20's `preventScroll`, FX-21's alt edit and KB-12's Escape key do not touch a click in the text). Unproven by a run that reproduces it. **Fix made (same file):** focus the editor, `editorCaughtUp`, click the paragraph, `editorCaughtUp`, check the selection is a caret, then End (the helper's documented order).

Both fixes: spec type check (Decision 35 command) on `tests/pv-policy.spec.ts`: no output, exit 0. Slot run (slot 2, 06:47 EST, real tree, `tests/pv-policy.spec.ts --repeat-each 3`, log `v7/unowned-logs/pv-policy.log`):
```
  15 passed (21.8s)
pv-policy exit 0
```
Every case three times, (c) and (e) included, none skipped. The (c) fix is shown to bite by PD-7's run above (the old check fails on today's tree); (e) is a timing failure, so three passes are evidence, not proof.

## (f) The 08:06 full run's failures that are not the tucked sidebar (w1d-opus-d, from the coordinator's message after the 08:50 reset)
Source: `node_modules/.cache/personal-word-beta/v7/WS-17-logs/full.log` (`123 failed`, `204 skipped`, `1864 passed (1.4h)`). Sorted by each failure's own page snapshot (`WS-17-full/*/error-context.md`): 113 show the sidebar tucked ("Show sidebar" strip, no "Project sidebar") and are WS-17's (T940, w1d-opus-a, whose notes/WS-17.md has the same split: its groups A and B). The other 10, each re-run alone in one slot run (08:57 EST, slot 2, build `build-exit=0 (try 1)`, logs `v7/UF-logs/a.log`, `b.log`, `c.log`):

| Failure in the full run | Cause | Whose | Now |
|---|---|---|---|
| `ed-export-keys.spec.ts:52` Tab order: received `"Section headings"` between "Include bibliography" and "PDF engine" | RD-1 (T906, approved) added the Section headings row; the test's list was out of date. Product right. | RD-1's; test fixed here (unowned file): `ORDER` gains "Section headings" | passes (all 6 cases of the file) |
| `ty-pdf-engine.spec.ts:21` "Tab from Include bibliography lands on PDF engine", Received inactive | the same row: Tab from Include bibliography now reaches Section headings | RD-1's; test fixed here (unowned): the step starts from "Section headings" | passes |
| `appearance.spec.ts:484` light and dark, open-beside colour on hover `rgb(108, 108, 116)` | KB-9 dims Open beside on the only open section (`disabled`), so the first row's button no longer recolours on hover. Product right (card KB-9). | KB-9's; test fixed here (unowned): adds a second section and hovers the row whose Open beside is live | passes (light and dark) |
| `kb-tab-ring.spec.ts:4` `outlineStyle` "none" | KB-11 (T852) is not finished: w1b-codex-a handed it off without ever running its new test (notes/KB-11.md: "Required E2E not run"). The test focuses the tab with `button.focus()` right after mouse clicks, and the ring rule is `:focus-visible` (inferred: Chromium does not show `:focus-visible` for a script focus after a pointer click). | KB-11's (T852, available after handoff): its test, not product | still fails, 3 of 3 (`--repeat-each 3`) |
| `my-images.spec.ts:444` alt text undo | FX-21's, as (c) above | FX-21 (T842) | not re-run (FX-21's file) |
| `ed-read-peek.spec.ts:46` | the Wave 0 flake (gate record: older than Wave 0) | none | passes 3 of 3 alone |
| `editor-toolbar.spec.ts:24` caret offset 19, expected 0 | timing under load (the editor had not caught up with the click; the class of 0.6.0 follow-up 3) | none now | passes alone |
| `pj-column-width.spec.ts:100` "Test not found in the worker process. Make sure test title does not change." | the spec's title was edited during the 1.4 h run (an artefact, not a failure) | none | passes alone |
| `performance.spec.ts:179` p95 72 ms > 50 | load: three workers on the 8 GB Mac during a whole-suite run | none | passes alone (`--workers 1`) |

Pasted results:
```
== a  (tests/appearance.spec.ts:484 tests/ed-export-keys.spec.ts tests/ty-pdf-engine.spec.ts tests/pj-column-width.spec.ts:100 tests/editor-toolbar.spec.ts:24)
  11 passed
a exit 0
== b  (tests/kb-tab-ring.spec.ts tests/ed-read-peek.spec.ts:46 --repeat-each 3)
  ✘  1 tests/kb-tab-ring.spec.ts:4:1 › focused active and inactive project tabs keep the full ring inside the tab strip
  ✘  4 tests/kb-tab-ring.spec.ts:4:1 › focused active and inactive project tabs keep the full ring inside the tab strip
  ✘  6 tests/kb-tab-ring.spec.ts:4:1 › focused active and inactive project tabs keep the full ring inside the tab strip
  3 failed
  3 passed
    Received: "none"
== c  (tests/performance.spec.ts:179 --workers 1)
  1 passed
c exit 0
```
The three test edits were each shown failing first by the full run itself (the lines quoted in the table); type check of the three specs (brief's full command): no output, exit 0. Old texts kept in the scratchpad (`*.before-unowned`). w1d-opus-a told (#4828) that these three files are done here.

### (a) follow-up, w1d-opus-e, 2026-12-15 10:20 EST
The proposed wait is now in `tests/sidebar-context-menu.spec.ts` `seedResearch` (registered on T929 TB-1, since no live card held the file): `await expect(alpha.locator(".source-pdf-name")).toHaveText("alpha.pdf");` (the PDF name sits in the collapsed source's details, so it is attached but not visible; `toBeVisible` failed 5 of 5 for that reason). Not proven passing yet: the whole spec now fails on the tucked sidebar (WS-17, T940, its list includes this spec). WS-17's workers: the path is registered on T929 until TB-1 is approved; tell me (w1d-opus-e) or the coordinator if you need it before then.
