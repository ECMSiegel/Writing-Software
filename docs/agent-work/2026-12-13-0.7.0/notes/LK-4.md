# LK-4 / T859 -- CLAIMED in Chromium

Changed only the shared background in src/components/paged-sheet.css to var(--desk, var(--line)). No floating, layout, storage or other interface changes. Added tests/lk-read-frame.spec.ts. Inspected both 0.6.0 Paper pictures named in the card. The Read picture has a darker inner band at the sheet edge. The editor has one uniform desk.

## Cause recorded before changing CSS

In src/components/paged-sheet.css the joint Read and Bibliography pane rule uses --surface. The .is-paged child in src/editor/editor.css uses --desk, as does the editor. Paper defines these as #f1efe8 and #e8e5dc respectively in src/looks/builtin.ts. Both exact values appeared on the Read path in Chromium. The editor round trip retained the prose and colours. Bibliography is still untested because the blank project lacked the expected sidebar entry.

## Fail-first

First attempt could not bind localhost (EPERM). Retried with sandbox approval. Full logs read under node_modules/.cache/personal-word-beta/v7/LK-4-logs/{red,paper}.log.

```
scripts/test-slot.sh "LK-4" -- bash -c 'npx vite build --outDir "$PW_OUTDIR" && PLAYWRIGHT_PREVIEW=1 npm run test:e2e -- tests/lk-read-frame.spec.ts -g "paper light plain" --trace off --output node_modules/.cache/personal-word-beta/v7/LK-4-red'
Running 1 test using 1 worker
Error: Read pane vs desk
Expected: "rgb(232, 229, 220)"
Received: "rgb(241, 239, 232)"
Error: Read vs editor
Expected: "rgb(232, 229, 220)"
Received: "rgb(241, 239, 232)"
Test timeout of 120000ms exceeded.
  - waiting for locator('[data-group="research"] .entry-main').filter({ hasText: 'Bibliography' }).first()
1 failed
  tests/lk-read-frame.spec.ts:11:7 › one desk through Read, editor and Bibliography: paper light plain
test-slot: 14:19:54 slot 1 released (LK-4) status=1
```

## Seeded reproduction before CSS change

The blank fixture had no source. Seeding one book made Bibliography reachable. Retried the command above with output ending in LK-4-seed. All three comparisons failed for the expected --surface versus --desk cause, without a timeout (LK-4-logs/seed.log).

```
Error: Read pane vs desk
Expected: "rgb(232, 229, 220)"
Received: "rgb(241, 239, 232)"
Error: Read vs editor
Expected: "rgb(232, 229, 220)"
Received: "rgb(241, 239, 232)"
Error: Bibliography pane vs desk
Expected: "rgb(232, 229, 220)"
Received: "rgb(241, 239, 232)"
1 failed
test-slot: 14:35:02 slot 1 released (LK-4) status=1
```

## Checks

Standalone strict spec type check had no diagnostics before or after seeding.

```
npx tsc --noEmit --skipLibCheck --target ES2022 --lib ES2022,DOM,DOM.Iterable --module ESNext --moduleResolution bundler --allowImportingTsExtensions --resolveJsonModule --jsx react-jsx --strict --noUnusedLocals --noUnusedParameters tests/lk-read-frame.spec.ts
```

First two npx tsc -b runs during T885 fault injection (board owner w1-sonnet-b, commented call at src/main.tsx:17). No edits outside this card.

```
src/main.tsx(13,1): error TS6133: 'installWebMenuGuard' is declared but its value is never read.
```

All 20 lk-read-frame titles below are new. Baseline fb-paged-read 2 and ed-read-peek 3. No skipped tests. Full browser log in node_modules/.cache/personal-word-beta/v7/LK-4-logs/green.log.

```
npm test -- src/layoutPrimitives.test.ts

> personal-word@0.6.0 test
> vitest run src/layoutPrimitives.test.ts


 RUN  v4.1.11 /Users/ethansiegel/Local Projects/VC Projects/Project 13 - Word Processor


 Test Files  1 passed (1)
      Tests  3 passed (3)
   Start at  14:36:24
   Duration  704ms (transform 77ms, setup 0ms, import 108ms, tests 126ms, environment 0ms)


npm test -- src/nativeControls.test.ts src/testEvidence.test.ts src/productName.test.ts

> personal-word@0.6.0 test
> vitest run src/nativeControls.test.ts src/testEvidence.test.ts src/productName.test.ts


 RUN  v4.1.11 /Users/ethansiegel/Local Projects/VC Projects/Project 13 - Word Processor


 Test Files  3 passed (3)
      Tests  33 passed (33)
   Start at  14:36:29
   Duration  1.23s (transform 194ms, setup 0ms, import 292ms, tests 792ms, environment 1ms)


> playwright test tests/lk-read-frame.spec.ts tests/fb-paged-read.spec.ts tests/ed-read-peek.spec.ts --trace off --output node_modules/.cache/personal-word-beta/v7/LK-4
Running 25 tests using 3 workers
  ✓   2 tests/ed-read-peek.spec.ts:34:1 › Tab reaches a footnote number in Read view and its note shows; Escape hides it (4.5s)
  ✓   3 tests/lk-read-frame.spec.ts:11:7 › one desk through Read, editor and Bibliography: paper light plain (5.4s)
  ✓   1 tests/fb-paged-read.spec.ts:113:1 › Read shows real pages with labels; the Page view toggle returns the continuous look and persists; font size repaginates (5.8s)
  ✓   4 tests/ed-read-peek.spec.ts:46:1 › Tab on past the number hides the note (3.4s)
  ✓   6 tests/fb-paged-read.spec.ts:167:1 › Bibliography shows real pages with no entry across a page end, and shares the Page view choice (3.9s)
  ✓   5 tests/lk-read-frame.spec.ts:11:7 › one desk through Read, editor and Bibliography: paper light color (4.5s)
  ✓   7 tests/ed-read-peek.spec.ts:54:1 › a mouse click on the number leaves no stuck peek (3.3s)
  ✓   8 tests/lk-read-frame.spec.ts:11:7 › one desk through Read, editor and Bibliography: paper dark plain (2.8s)
  ✓   9 tests/lk-read-frame.spec.ts:11:7 › one desk through Read, editor and Bibliography: paper dark color (2.9s)
  ✓  10 tests/lk-read-frame.spec.ts:11:7 › one desk through Read, editor and Bibliography: sepia light plain (2.7s)
  ✓  11 tests/lk-read-frame.spec.ts:11:7 › one desk through Read, editor and Bibliography: sepia light color (2.7s)
  ✓  12 tests/lk-read-frame.spec.ts:11:7 › one desk through Read, editor and Bibliography: sepia dark plain (2.9s)
  ✓  13 tests/lk-read-frame.spec.ts:11:7 › one desk through Read, editor and Bibliography: sepia dark color (2.8s)
  ✓  14 tests/lk-read-frame.spec.ts:11:7 › one desk through Read, editor and Bibliography: night light plain (3.6s)
  ✓  15 tests/lk-read-frame.spec.ts:11:7 › one desk through Read, editor and Bibliography: night light color (2.5s)
  ✓  16 tests/lk-read-frame.spec.ts:11:7 › one desk through Read, editor and Bibliography: night dark plain (3.0s)
  ✓  17 tests/lk-read-frame.spec.ts:11:7 › one desk through Read, editor and Bibliography: night dark color (2.5s)
  ✓  18 tests/lk-read-frame.spec.ts:11:7 › one desk through Read, editor and Bibliography: high-contrast light plain (2.6s)
  ✓  19 tests/lk-read-frame.spec.ts:11:7 › one desk through Read, editor and Bibliography: high-contrast light color (3.8s)
  ✓  20 tests/lk-read-frame.spec.ts:11:7 › one desk through Read, editor and Bibliography: high-contrast dark plain (3.7s)
  ✓  21 tests/lk-read-frame.spec.ts:11:7 › one desk through Read, editor and Bibliography: high-contrast dark color (3.6s)
  ✓  22 tests/lk-read-frame.spec.ts:11:7 › one desk through Read, editor and Bibliography: default light plain (6.2s)
  ✓  23 tests/lk-read-frame.spec.ts:11:7 › one desk through Read, editor and Bibliography: default light color (7.6s)
  ✓  24 tests/lk-read-frame.spec.ts:11:7 › one desk through Read, editor and Bibliography: default dark plain (6.7s)
  ✓  25 tests/lk-read-frame.spec.ts:11:7 › one desk through Read, editor and Bibliography: default dark color (7.3s)
  25 passed (1.4m)
test-slot: 14:42:02 slot 2 released (LK-4) status=0
```

After T885 restored its call, the final check passed.

```
npx tsc -b
(exit 0, no output)
```

## Picture list

256 PNGs under node_modules/.cache/personal-word-beta/v7/LK-4/lk-read-frame-*/. The folder suffix identifies each executed look, scheme and palette above. Each folder has these pairs, in capture order per view, for the Evening crossing project with prose in Opening, one book and Page view on. Open Read manuscript (read), then click Opening (editor). For each pair ask whether the same single desk colour surrounds the sheet without an extra frame.

- read-2560x1415-rest.png and editor-2560x1415-rest.png
- read-1240x840-rest.png and editor-1240x840-rest.png
- read-862x682-rest.png and editor-862x682-rest.png
- read-850x600-rest.png and editor-850x600-rest.png

Default light and dark in Plain and Color also have each pair with rest replaced by hover, focus and reduced (hover the Page view control or editor, Tab onward, enable Reduce Motion). Paper and Sepia keep their fixed base under either system scheme. Reviewed Paper light Plain at 2560 and Default dark Color at 1240. The two-tone Read frame is gone. The editor still has a separate lighter area below the end of the short document at 2560, outside its desk. No change to that editor area. No Default mismatch.

## Mac-only check

Choose Paper, open a section in Page view, switch to Read, back to the section and then Bibliography. Check for one uniform background around each page. Repeat with Default, Sepia, Night and High contrast in light and dark.

## Document lines

Read's and Bibliography's page view sit on the same desk colour (`--desk`) as the editor's page.
