# Second review of SC-15 (T1067) -- w2c-rev-j, Opus reviewer, 2026-12-17

Verdict: **approve**. The three points of the first rejection are closed, and the coordinator's rulings 5, 6 and 7 are built and tested. CLAIMED: Chromium and WebKit test browsers only; not run in the Mac app. My SC-16 review (REVIEW-SC-16-2.md) covers the shared tree, the patch check and the logs; only what is SC-15's is here.

## The first review's points
1. **"How SC-15 and SC-10 meet"** now describes SC-10's real rule (in the mode, `mutate` and `editorFor` read `liveIds()`; `split.panes` outside it). "For the merge (repair)" names the (a4) change and the (f2) change and asks for sc-undo after the merge; sc-undo ran on the final code (`cards-final.log`, 29 passed, 07:28:58, newer than the last sc-undo edit 07:25:35).
2. **Coming back from a saved version (ruling 5):** the place is read from SC-10's `anchor()` in the render where a version stops the mode (`src/app/useSectionScroll.ts:345-348`) and put back with `restoreAnchor` one frame after the shell registers (`:357-358`). Test (h) starts 400 px into Section 3 and asserts -400 twice. My Q3 (Chromium and WebKit): -400 before, -400 after. The repairer's doctor A turns (h) red (`Received: 0`).
3. **Fail-first on the final spec:** `panes-base.log` (base + SC-16 alone) shows (a), (b)&(c), (d)&(e), (h), (i) red, one line each; (f)&(g) passes and the notes say why (SC-16's pending reveal now brings Section 3 back). Doctor B (the card's two doctors) turns (f)&(g) and (h) red.

## Rulings
- **6, deleting the caret's section beside a PDF (mode only):** `src/App.tsx` `remove` selects the split's pane onto `p.order[0]` before the prune. Test (i) and my K3b (the caret's section is the first one): the same PDF node stays, the pane names the section the caret lands in. Mode off is untouched (`sectionScroll.state === "on"` in the condition).
- **7, stable `setActive`:** the hook keeps App's setter in a ref and hands out one callback (`:115-117`), so `reveal`, `revealSection` and the entering effect keep their identity whatever App passes. App now passes `openEntry`.
- **`openEntry` as the hook's `setActive` with a split of two sections:** `paneScrollState` counts the split's entry panes whenever `splitOn` (which does not depend on the window's width), so two writing panes always pause the mode and the hook never calls it there. With a PDF beside, every caret move goes through `select`, which never focuses the PDF pane.

## Probes (logs in `v7/review-SC-16M-logs/`)
| Probe | Chromium | WebKit |
|---|---|---|
| Q1 pages: beside a PDF the caret goes 2, 4, 1, 3; the saved pane follows; same PDF node and page (1441 / 1475 unchanged); four wheels write nothing to `personal-word.split.<id>` | pass | pass |
| Q1 continuous: the same | the caret moves pass; the sidebar click on 5 leaves 5 at +181 (scroll range clamp, seen by the first review too) | same |
| K5 beside a PDF, 12 wheels up and down | no write at all | no write at all |
| K3a beside a PDF, an arrow across the edge from 2 into 3 | pane follows, same PDF node, Section 3's editor not reloaded, "Z" lands in 3 | same |
| K3b beside a PDF, delete the caret's (first) section | PDF stays, pane on Section 2 | same |
| K3c beside a PDF, " kept words" typed in 3, 3 deleted, the notice's Undo at once | Section 3 back with " kept words" (stored and in its editor), PDF still beside, same node | same |
| Q2 beside a PDF, Projects and back | PDF beside, the caret's section on top | same |
| Q3 version shown from 400 px into Section 3, Back, close History | -400 -> -400 | same |
| K4 Restore this version from 400 px into 3 (after typing) | restored text, typed text gone; caret and view on Section 1 (restore's own `setActive(order[0])`) | same |

## Notes for the merge (not rejection points)
- **Test gap:** the entering effect's `!reveal.pending()` guard (`useSectionScroll.ts:356`) can be removed with sc-jumps, sc-panes and sc-reveal all green (`docC.log`, 31 passed). It matters only when the mode is entered with a jump already waiting for a section whose kept selection differs from its start.
- Already known, not repeated: sc-reveal:287 loosened here (and failing in WebKit on the base tree as well, see REVIEW-SC-16-2.md), `p.order[0]` in `remove` for SC-13, `removeMany` left as is (flagged by the repairer), comments.spec:38.

## Not checked
- The Mac app, hand-test lines 10 and 18 (restarts).
