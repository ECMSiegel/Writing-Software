# CH-Z3 -- Zotero panel: refresh since last time, "Refresh everything", removed items, change notice (T690) -- b4-ch20 (Sonnet)
Status: CLAIMED (in review). Nothing here is VERIFIED. Nothing ran against a real Zotero.

## What changed
- `src/research/ResearchPanel.tsx`: the old inline refresh (full read, `previewZoteroChanges`) is replaced by `refreshZotero(full)` calling `refreshFromZotero(latest.current.sources, {since: latest.current.zoteroVersion, full})`; the status line shows `zoteroStatusText(...)`; a result goes to `onImportCsl(result)` as before; an error shows its text verbatim (`err.message`; `fetchZoteroItems` already wraps Rust errors as `Error(String(error))`). Buttons: "Refresh from Zotero" (incremental when a version is stored, else full) and "Refresh everything" (full). Both disabled while reading. A source with `notInZotero` shows "No longer in Zotero" (`span.source-not-in-zotero`, inside the muted `<small>` line). While connected, an effect runs `pollZoteroUpdates({since: zoteroVersion, signal})`; on a change the status reads "Zotero has changes -- choose Refresh from Zotero to review them." and nothing is applied. It is aborted on Disconnect, unmount, project change, and restarted when the stored version changes (so a refresh you just applied does not announce itself). Polling errors are swallowed (a failed background look is not shown); polling stays off until Connect (`useState(false)` unchanged). The old texts "Connected to local Zotero -- ..." are gone (no spec used them); "Zotero refresh: disabled", "Local Zotero refresh enabled -- not yet contacted.", "Disconnected from local Zotero." are unchanged.
- `src/research/CslImportPreview.tsx`: when the result carries `zotero.removedSourceIds`, a section "No longer in Zotero -- kept in your project" lists those titles (from `existingSources`); the confirm button is also enabled when there are removed/back marks and nothing else is picked (App's `confirmSourceImport` already applies marks with a safety snapshot).
- `tests/zotero.spec.ts`: one new case (both buttons, desktop-only text for each, the tag on a seeded source, screenshots).
- No CSS touched; no new package.

## Fail-first
Old panel (`git show HEAD:src/research/ResearchPanel.tsx` in a scratch copy under the scratchpad, never the shared file), served from slot 2, log `node_modules/.cache/personal-word-beta/v6/CH-Z3-logs/run.log`:
```
  ✓  1..3 (the three older zotero.spec.ts cases)
  ✘  4 tests/zotero.spec.ts:91:1 › Zotero panel: both refresh buttons, desktop-only text for each, and the removed-item tag (6.5s)
      - waiting for getByRole('button', { name: 'Refresh everything', exact: true })
```
(The first version of my new case also had a spec bug: after reload it landed on the Projects page; fixed with `folio.lastProject` + `personal-word.restoreTabs`.)

## Checks
- TSC `npx tsc -b`: clean.
- UNIT `src/layoutPrimitives.test.ts src/nativeControls.test.ts src/testEvidence.test.ts src/productName.test.ts src/research/zotero.refresh.test.ts`: 5 files, 47 passed.
- E2E (slot 2) `tests/zotero.spec.ts tests/research.spec.ts tests/w9-research-panel.spec.ts tests/research-library.spec.ts`: 32 passed, 1 failed (my new case, the reload bug above); after the fix `tests/zotero.spec.ts` alone: 4 passed (`run2.log`). The other three files were not re-run after the spec-only fix (the product code did not change between the two runs). `tests/research-library.spec.ts` ran 32 passed in the first run; the card's list is these four files, all covered.
- Cannot be run in the browser preview: the removed-items list in the dialog, the incremental/full choice, the change notice, polling and abort, and the error text from Rust (hand-test line 15).

## Differences between card and code
- Card says polling starts "with since = the stored version": when no version is stored yet, the first poll reads the library and announces changes once (the first refresh is a full read anyway). Kept as written.
- `research.zoteroVersion` is read from `data` (the panel's research prop), the same data `latest.current` holds; no new prop was needed (Stop condition not met).
- No fixed width sample for "Plain vs Color": no CSS touched.

## Chicago output lines
None.

## Screenshots
`node_modules/.cache/personal-word-beta/v6/CH-Z3/zotero-Zotero-panel-both-r-3fc6c-ch-and-the-removed-item-tag/`: `zotero-light-900/1280/1600.png`, `zotero-dark-900/1280/1600.png` (light = Reduce Motion off, dark = Reduce Motion on) showing the connected row (both buttons) and a source with the tag, plus `refresh-everything-focus.png`. Opened `zotero-light-900.png`: three buttons on one line, tag reads "Book -- 0 footnotes, 0 quotes -- No longer in Zotero". Hover not shot (no new hover rule); the dialog section is not shot (not drivable in preview).

## Mac-only check
- On the Mac app with Zotero running (local API on): Connect, press "Refresh everything", check the review dialog lists removed items under "No longer in Zotero -- kept in your project" and that confirming keeps them with the tag; change something in Zotero, wait about 30 s, check the notice appears and nothing is applied until "Refresh from Zotero".

## Document lines
- `docs/user-guide.md`: "Refresh from Zotero reads only what changed since your last refresh; Refresh everything reads the whole library and also marks sources that are no longer in Zotero. Those sources stay in your project with a 'No longer in Zotero' tag. While connected, the panel tells you when Zotero has changes."
- `docs/limitations.md`: "The Zotero change notice and the removed-items list were only tested with faked replies, never a real Zotero."
