# CI-3s3 -- Page counts read before pagination's next frame (T794, fu3-s3)

Verdict: **TEST race, all nine listed tests fixed** (plus one more of the same shape in a file I hold). No product
code changed. CLAIMED, not VERIFIED.

## Cause, in plain words
In Page view the editor draws "page spacers" (the gaps between pages) and, in tables, copies of the header rows.
They are decorations of the pagination plugin, not part of the document. When Page view is turned off, the
spacers are not removed at once: `src/Writer.tsx:856-882` (read; its effect depends on `layout.mode`, which is what
Page view switches) reacts to the layout change with
`requestAnimationFrame(() => paginate(editor.view, true))`; on that frame `computeBoundaries` finds no `.is-paged`
ancestor (`src/editor/pagination.ts:82-83`, read) and returns no boundaries, `paginate` dispatches them, and the
spacers and header copies go. Pagination's own loop (`pagination.ts:289-305`, read) also works one frame at a time.
The tests turned Page view off (`setPageView(page, false)`, which waits only for `.is-continuous`) and then read the
spacer count ONCE: if no frame had been drawn in between, the old spacers were still there. A person cannot see
spacers one frame late; the page is right on the next frame.

## Sorting (every listed test)
| test | failing read (37086b5) | sorted |
|---|---|---|
| `rp-units.spec.ts:47` | line 59 `spacerCount` 0, received 13 | fixed |
| `rp-code.spec.ts:115` | line 127 `spacerCount` 0, received 1 | fixed |
| `rp-lists.spec.ts:143` | line 159 `spacerCount` 0, received 1 | fixed |
| `rp-lists.spec.ts:586`, `:605`, `:631` | line 501 (`sameDoc`, shared) `spacerCount` 0, received 1 | fixed (one line) |
| `rp-quotes.spec.ts:133` | line 147 `spacerCount` 0, received 1 | fixed |
| `rp-tables.spec.ts:699` | line 709 `spacerCount` 0, received 2 | fixed |
| `rp-tables.spec.ts:1050` | line 1055 `copyCount` 0, received 2 | fixed |
| extra: `rp-tables.spec.ts:390` (case g) | line 402, the same one-shot read after Page view off | fixed; NO doctored failure on record (it passed the sweep by chance or by timing): included in the x5 runs |

No artefacts among them. The same mode's artefacts named on the card (`rp-tables:559`, `rp-footnotes:473`,
`pages-gap:119`/`:243`) were left alone.

## What changed
Eight lines, one for one (line numbers unchanged, so `file:line` targets and the shared line 501 still hold):
`expect(await spacerCount(page)).toBe(0);` -> `await expect.poll(() => spacerCount(page)).toBe(0);` (and the same
for `copyCount` at `rp-tables:1055`), at `rp-units:59`, `rp-code:127`, `rp-lists:159`, `rp-lists:501`,
`rp-quotes:147`, `rp-tables:402`, `rp-tables:709`, `rp-tables:1055`. The poll keeps the default expect timeout (no
timeout passed), no blind wait, nothing skipped; the assertion still says "no spacer with Page view off".

Why not one fix in the shared helper (card step 2): pagination sets no DOM-visible "settled" mark (read
`pagination.ts`: the only state is the plugin state and closure variables `frame`/`followUps`; `pending` is a
WeakMap). The card's fallback applies: poll the count to its expected value at the call sites.
`tests/pages-helpers.ts` (`setPageView`, about 40 importing specs, split-pane callers among them) and
`tests/rp-helpers.ts` are UNTOUCHED, so no broad run of their users was needed.

Other zero-count reads in these files, left on purpose: `rp-tables:331`, `:948`, `:952`, `:955`, `rp-quotes:303`,
`:313` assert that an element that should never exist in that state is absent (no Page-view switch before them);
an early read cannot make them fail. Other specs that check spacers after Page view off already use a retrying
`toHaveCount(0)` (`pages.spec.ts:388`; `rp-footnotes.spec.ts:247` does the same for `.page-footnotes`).

Label note: `run.sh` writes "T787 CI-3r" into every slot label, so my three logs carry that label; they are T794's runs.

## Fail-first (CI-3r's doctored alone-run on the clone of 37086b5, per the batch's shared paragraph)
`v6/CI-3r-logs/alone-raf-raf-150.log` (raf:150, `--repeat-each 2 --workers 1`), each failed 2 of 2 at the lines
above ("Expected: 0", "Received: 13 / 1 / 2"), e.g.
```
tests/rp-units.spec.ts:47 | Received: 13 | > 59 |   expect(await spacerCount(page)).toBe(0);
tests/rp-lists.spec.ts:586 | Received: 1 | > 501 |   expect(await spacerCount(page)).toBe(0);
tests/rp-tables.spec.ts:1050 | Received: 2 | > 1055 |     expect(await copyCount(page)).toBe(0);
```
Undoctored (`alone-raf-off.log`): all passed. No temporary hook of my own was used.

## Checks
All through `docs/agent-work/2026-12-09-0.6.0/tools/ci-timing/run.sh` (it took slot 2 itself; `CI=1 --workers 1
--retries 0 --trace retain-on-failure`, as GitHub), on the shared tree with my edits. Logs under
`node_modules/.cache/personal-word-beta/v6/CI-3s3-logs/`, each read to the end. The ten locations are
`rp-units:47`, `rp-code:115`, `rp-lists:143`, `:586`, `:605`, `:631`, `rp-quotes:133`, `rp-tables:390`, `:699`, `:1050`.
- Doctored, `raf:150 --repeat-each 5` (`raf150-x5.log`; the log shows `inject.py: .../dist-2/index.html doctored
  with CI_TIMING=raf:150`): **50 passed (14.9m)**, slot released status=0. Each of the ten passed 5 of 5; before the
  fix the nine listed ones failed 2 of 2 under the same mode.
- Undoctored, `off --repeat-each 5` (`off-x5.log`; `inject.py: CI_TIMING=off ... left as built`): **50 passed
  (8.9m)**, status=0.
- The five touched files whole, once, undoctored (`off-whole.log`): **1 failed, 72 passed (10.0m)**. The failure is
  `rp-lists.spec.ts:372` case (h), the keystroke budget (95th percentile 51.3 ms, limit 50, line 423): on the
  busy-Mac list, a timing budget, and not a line this card touched. Re-run alone at once (`h-alone.log`): **1 passed
  (25.5s)**, status=0. Not a regression.
- `tsc` does not cover `tests/` (card note); running the files is the check. No temporary hook was added, so none to
  remove: `git diff --stat -- tests/` for my paths shows 5 files, 8 insertions, 8 deletions, all the poll swap.
- Not run: a broad run of `pages-helpers.ts` users -- that file and `rp-helpers.ts` are unchanged.

## Mac-only check
None (tests only). Hand-test sanity line that already holds: in the Mac app, open a long document in Page view,
turn Page view off: the page gaps vanish at once and the text runs continuously.

## Document lines
None.
