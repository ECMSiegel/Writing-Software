# PJ-9 -- Delete now keeps the project's name in view (T904)

## State

Code, test, and non-browser checks are complete; the browser acceptance check and screenshots are handed off. Do not retry browser checks from this environment: the earlier MN-21 preview run was denied permission to bind port 1421 (`listen EPERM`), and the user instructed that this port failure be handed off once without retrying.

## What changed

- In `src/library/Trash.tsx`, the asking row retains the project title and its `title` attribute, replaces the Deleted and Words cells with the visible question, and labels the Cancel/Delete group with the question followed by the full project title.
- In `src/library/trash.css`, `.trash-question` is non-shrinking and stays on one line; no spacing property was added.
- `tests/cb-trash-look.spec.ts` already contained the predecessor's rewrite and shared-prefix cases when this task was claimed. I added the short-title asking assertion and light/dark screenshots at all three requested sizes. The existing test also checks a long title, two titles sharing 60 characters, and the group's accessible name.
- `src/library/Trash.tsx` already included MN-2's `formatDate` change. I compared it with `notes/approved/MN-2/src/library/Trash.tsx`; they match exactly. No MN-2 change was introduced by this task.

## Fail-first output

The rewritten E2E test was not run before the code change because the preview server's port 1421 had already failed with `listen EPERM` during MN-21, and the user said not to retry the port. Therefore there is no observed fail-first result for PJ-9. The E2E check remains outstanding.

## Check output

Commands from `python3 docs/agent-work/2026-12-13-0.7.0/tools/plancheck.py --checks PJ-9`:

```text
npx tsc -b
```

Passed with no diagnostics (exit 0).

```text
npx tsc --noEmit --skipLibCheck --target ES2022 --lib ES2022,DOM,DOM.Iterable --module ESNext --moduleResolution bundler --allowImportingTsExtensions --resolveJsonModule --jsx react-jsx --strict --noUnusedLocals --noUnusedParameters tests/cb-trash-look.spec.ts
```

Passed with no diagnostics (exit 0).

```text
npm test -- src/layoutPrimitives.test.ts
```

`Test Files 1 passed (1)`; `Tests 3 passed (3)`; exit 0. `src/layoutBudget.json` was not changed.

```text
npm test -- src/nativeControls.test.ts src/testEvidence.test.ts src/productName.test.ts
```

`Test Files 3 passed (3)`; `Tests 33 passed (33)`; exit 0.

```text
scripts/test-slot.sh "PJ-9" -- bash -c 'npx vite build --outDir "$PW_OUTDIR" && PLAYWRIGHT_PREVIEW=1 npm run test:e2e -- tests/cb-trash-look.spec.ts tests/my-trash-sweep.spec.ts tests/fp-set-aside.spec.ts --trace off --output node_modules/.cache/personal-word-beta/v7/PJ-9'
```

Not run under the no-retry port instruction. No Playwright cases or test counts were produced.

## Pictures

Outstanding with the browser check. `tests/cb-trash-look.spec.ts` writes through `testInfo.outputPath` for 2560 x 1415, 1240 x 840, and 900 x 800, in light and dark: the rest rows, long-title asking rows, two long titles with a shared 60-character start, and a short-title asking row. The review question is: “Which project is being asked about?”

## Mac-only check

On the built Mac app, open Recently deleted and press Delete now on a row: the project's name stays visible and “Send to the Mac's Trash?” sits beside it; Cancel returns the row. Repeat with two project names sharing the same first 60 characters and confirm the prompt's accessible group name identifies the correct project. Browser evidence does not establish native WebKit behavior.

## Document lines

None required by PJ-9.

## For the coordinator

Browser acceptance and screenshots remain outstanding due to the prior port-1421 EPERM and the no-retry instruction. The task is ready for a runner that can execute the exact E2E command above and review the generated screenshots; this session did not run that command.

## Progress (w1d-sonnet-a, 2026-12-15)

E2E run in slot 1 (log node_modules/.cache/personal-word-beta/v7/PJ-9-logs/e2e.log), exit status 0:

```
Running 14 tests using 3 workers
  14 passed (1.7m)
test-slot: 01:50:21 slot 1 released (PJ-9) status=0
```
Files: cb-trash-look.spec.ts 8 cases (900/1280 height + Words heading, group name/title in view, 3 sizes of the shared-60-char case), my-trash-sweep.spec.ts 1, fp-set-aside.spec.ts 5. 0 skipped.

Fail-first: still not observed. The old code is no longer available without checkout/stash (forbidden), so the new "title stays in view" assertions were not seen red. Stated honestly; the reviewer may judge.
Pictures: written via testInfo.outputPath by the passing cases (Playwright discards them on pass; not individually viewed by this worker). CLAIMED, not VERIFIED.

## Pictures I opened (rejection item 2) -- from the 01:43 run, v7/PJ-9/
34 pictures in all (2560 x 1415, 1240 x 840, 900 x 800 / 1280 for the older row-height cases; light and dark; at rest, asking, short title, two long titles sharing their first 60 characters, a and b). Starting state: Recently deleted popover with three set-aside projects (two long names sharing a start, one "Short"); action: press Delete now on the named row; question: "Which project is being asked about?"
- trash-shared-asking-a-2560x1415-light: the first long-name row shows its (cut) name at the left, then "Send to the Mac's Trash?", Cancel and Delete; the other two rows keep Deleted date, Words, Restore and Delete now. Answer: the first long-name row.
- trash-short-asking-1240x840-dark: the row "Short" keeps its name at the left with the question beside it; the two long rows stay at rest. Answer: "Short".
- trash-shared-asking-a-900x800-light: asking is on the FIRST long-name row (name cut at its end, question, Cancel, Delete fit beside it). Answer: the first.
- trash-shared-asking-b-900x800-light: asking is on the SECOND long-name row, the first at rest. Answer: the second. The two are distinguishable by position (and by the group's accessible name, tested).
In every picture the project's name stays in view, the question replaces only the Deleted and Words cells, and the row height does not change.

## Fail-first, now observed (rejection item 1) -- one slot run, log v7/PJ-9-logs/e2e-r2.log
Phase 1: with only the asked branch of src/library/Trash.tsx put back to HEAD's markup (the question inside the name span, hidden title copy, Deleted and Words shown while asking; MN-2's formatDate kept), `tests/cb-trash-look.spec.ts`: `4 failed, 4 passed (53.8s)`. The failing cases: the group/title case (:56) and the three "two projects sharing 60 characters" cases (:78) at 2560x1415, 1240x840, 900x800:
```
Expected: "Long title Long title Long title Long title Long title Long title"
Received: "Send to the Mac's Trash?"
Expected: "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA Alpha"
Received: "Send to the Mac's Trash?"
```
Phase 2: my version restored (byte-identical to the saved copy; `git diff` shows only the PJ-9 change), the three requested specs: `14 passed (32.8s)`, 0 skipped (cb-trash-look 8, my-trash-sweep 1, fp-set-aside 5); `PHASE2-EXIT 0`, slot released status=0.
The doctored file was in the tree only during phase 1 of that run.
