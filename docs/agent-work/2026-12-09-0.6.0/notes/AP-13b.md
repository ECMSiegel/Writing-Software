# AP-13b notes (T775, worker w2b-ap13b, Sonnet) -- CLAIMED, not verified

## What changed
- `src/Writer.tsx`: new optional prop `layoutTraits?: LayoutTraits` (type import, destructure, type line, one prop on the editor's `<PageLabels layout={layoutTraits}>`). Net +5 lines of mine. It is read only in JSX; `useEditor` does not use it, so a change to it cannot re-create the editor. `templateId` stays (still passed to PageLabels).
- `src/app/paneWriter.tsx`: `layoutTraits={projectLayout(project)}` on `<Writer>`.
- `tests/ap-editor-page-labels.spec.ts` (new): APA template shows "1" on sheet 1; Chicago shows no label on sheets 0/1, switching citation style to APA gives "1", back to Chicago gives none; SHOTS.

## Card vs code (Decision 9)
The card says an APA project's first sheet shows no number today. Code says: a project made from the "APA 7 student paper" template already numbers the title page 1 (`layoutTraits("apa")`). The failing case is a project whose citation style is switched to APA on a Chicago-template project (templateId is still "chicago"). The test covers both.

## Fail-first (`AP-13b-logs/failfirst.log`, untouched tree)
```
1 failed: tests/ap-editor-page-labels.spec.ts:33 › Chicago project: ... switching to APA numbers it 1
Error: expect(locator).toHaveText(expected) failed   Expected: "1"   element(s) not found
2 passed (APA template case passes on today's tree: see Card vs code)
```

## Checks
- TSC: `npx tsc -b` clean.
- UNIT `npm test -- src/editor src/fileSize.test.ts src/templateIdLiterals.test.ts src/export/chicagoUnchanged.test.ts` (covers RATCHET, GUARDS, BUDGET, PINNED, never -u): 36 files, 500 tests pass (`unit.log`). Writer.tsx is 1,664 lines (ceiling 1,678; other tasks' edits included).
- E2E (slot 2, `accept.log`): ap-editor-page-labels, pages, hs8-page-numbers, ap-references: 14 passed. Chicago specs unchanged.

## Screenshots
`node_modules/.cache/personal-word-beta/v6/AP-13b-shots/` (12 files: apa|chicago x light|dark x 1600|1280|900; full window, page view, first sheet). Looked at apa-dark-1280 (a "1" at the top right of the title sheet) and chicago-light-900 (first sheet bare). Not looked at individually: the other ten.

## Mac-only check
In the Mac app: make an APA 7 student paper, or switch a Chicago project's citation style to APA 7; in page view the title page shows 1 at the top right (default position). A Chicago project's title page shows none.

## Document lines
Remove the AP-12 limitation line "The editor's page numbers do not yet number an APA title page as page 1" (now fixed).
