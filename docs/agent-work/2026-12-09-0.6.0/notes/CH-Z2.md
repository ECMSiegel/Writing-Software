# CH-Z2 -- Zotero refresh logic (T689) -- b3-ch15 (Sonnet)
Status: CLAIMED (in review). Nothing here is VERIFIED. Nothing ran against a real Zotero: all replies are faked `invoke` answers.

## What changed
- `src/research/zotero.ts`: new `refreshFromZotero(sources, {since?, full?}, deps?)` (deps: `fetchAll`, `resource`, `signal`), `zoteroItemKey(source | cslId)`, `zoteroStatusText(info)`, type `ZoteroRefreshInfo` (`mode`, `version?`, `removedSourceIds`, `backSourceIds`, plus an extra optional `emptyReply`), `ZoteroImportResult.zotero?`, `PollOptions.since?` (the poller starts from it). `ZOTERO_COMPARED_FIELDS` gained the 17 new fields (not `notInZotero`). `previewZoteroChanges` unchanged (never prunes).
- Key rule: `cslData.zoteroOrigin.itemKey` first (a URL form is cut down to its key), else a `cslId` of the form `.../zotero.org/users|groups/<x>/items/<KEY>`. A plain cslId such as "z1" has no key (a CSL-file import is never marked removed). No `/deleted` call.
- Removed = keyed sources absent from a full read (including ones already marked); back = present and `notInZotero`. A full read with an empty reply and keyed sources: nothing marked, `emptyReply: true`, and the status text says so. Incremental and "unchanged" reads never mark anything.
- New `src/research/zotero.refresh.test.ts` (11 tests, a to h of the card plus key, status and compared-field cases).

## Fail-first
`npm test -- src/research/zotero.refresh.test.ts` before the code: `Tests  10 failed | 1 passed (11)` (missing exports, e.g. `refreshFromZotero is not a function`, and `expected [ Array(21) ] to include 'articleNumber'`). After: all pass.

## Checks
- UNIT `zotero.refresh.test.ts zotero.test.ts zotero.adversarial.test.ts`: 3 files, 81 passed.
- TSC `npx tsc -b`: no output (clean).
- No test in `zotero.test.ts` pinned the exact compared-field list.

## Chicago output lines
None.

## Differences between card and code
- None found. The Rust error texts pass through because `fetchZoteroItems` wraps with `String(error)`; a rejection that is an `Error` object would get an "Error: " prefix (Tauri rejects with the plain string).
- Existing sources imported before this change have no base for the 17 new fields, so a refresh may show them as clean remote updates; unverified against a real Zotero.

## Mac-only check
- On the Mac app with Zotero running: a "Refresh" must still read the library (this card adds no button; CH-Z3 wires it). Never run against a real Zotero here.

## Document lines
- `docs/limitations.md`: "The Zotero refresh logic (since-version reads, removed and returned items) was only tested with faked replies, never a real Zotero."
