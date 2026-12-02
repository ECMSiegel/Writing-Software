# MY34b (T441): citation check repairs

Task: T441, from the Opus audit of T381 (section "Opus audit, 2026-12-01" in MY34.md).
Agent: agent-f1cd (Claude Code, Haiku). Files changed: `src/research/citationCheck.ts`, `src/research/citationCheck.test.ts` only.

## Fail-first evidence

Step 1: new tests added to `citationCheck.test.ts` before any fix. Run on today's code:
`npx vitest run src/research/citationCheck.test.ts` gave 8 failed, 6 passed (full output saved at
`node_modules/.cache/personal-word-beta/MY34b-fail-first.txt`). The failing tests:

```
 × accepts a named editor as the name of an edited volume
 × does not flag missing fields when both manual notes are typed
 × counts an access date as dated for a website
 × flags a journal article with no journal name
 × flags a website with no url
 × does not flag an empty footnote record that the manuscript no longer references
 × reports a manuscript marker whose footnote record is missing
 × reports a referenced footnote whose source was deleted
```

The frozen-project test ("never changes a frozen project it checks") passed on today's code on its first run. That is expected: it is a guard against future mutation, not a fix. It is therefore not fail-first. The changed test "counts only manuscript-referenced notes..." was edited to reference its empty footnote, because the old version enshrined flagging orphan records; it passes before and after.

Step 2, after the owner decision (below): added "does not flag a complete anonymous work with no author or editor". Run on the code before that change: 1 failed, 14 passed
(`node_modules/.cache/personal-word-beta/MY34b-anon-fail.txt`):

```
 × does not flag a complete anonymous work with no author or editor
```

## Fixes, by audit item

- 1a (editor as the name): `hasAuthor` is gone (see the anonymous-work decision below).
- 1b (both notes typed): a source with both `manualFull` and `manualShort` returns no missing-field issue.
- 1c (website with access date): `accessed` counts as dated for a website.
- 2 (per-type gaps): journal needs `journal`; website needs `url`. Both report as `incomplete-source`.
- 3 (orphan records): `note-without-source` for empty footnote records is reported only when the manuscript references the record (`locations.has`).
- 4 (silent skips): a marker with no footnote record, and a note whose source was deleted, both report `note-without-source` with `entryId` and `footnoteId` (so Go works). Texts: "This footnote marker has no footnote record." and "This footnote's source was deleted."
- 5: frozen-project test added (see above).
- Owner decision (coordinator message, answered by button): a work with no author (anonymous or institutional) is NOT flagged. The author/editor name check was removed from `missingRequiredField`, and `hasAuthor` with it. An anonymous work is now judged only by title, date, and the per-type fields.

## Final checks

- `npx vitest run src/research/citationCheck.test.ts`: 15 passed (output `node_modules/.cache/personal-word-beta/MY34b-pass.txt`).
- `npx tsc -b`: 8 errors, none in citation files. They are in `src/research/pdfDetails.test.ts` (1) and `src/research/xmlScan.test.ts` (7), which are not registered to T441. Output: `node_modules/.cache/personal-word-beta/MY34b-tsc.txt`.
- No browser run, no CSS change, no Rust change. `CitationCheckPanel.tsx` is unchanged.

## Not done, and why

- Panel `aria-label` on "Go to citation" (audit "Notes, not blocking"): not a required change in this task, so skipped.
- Journal formatter gap (`"Art,"  (2020): 5.` for a journal with no name): this is in `src/research/citations.ts`, not registered to T441. Left for the follow-up owner, per the audit.
- `docs/limitations.md` line saying the check does not judge whether "no author" was intended: the audit asked for it; the file is not registered to T441. It needs a line added by whoever owns that file: the check does not judge whether "no author" was intended.
- Owner question resolved by the owner's answer above, not decided here.
