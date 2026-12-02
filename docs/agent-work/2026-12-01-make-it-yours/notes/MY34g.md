# MY34g (T455): manual placeholder gained a trailing full stop in the Markdown export

Agent: agent-37ac (Claude Code, Haiku). Files: src/research/citations.ts, src/research/citations.test.ts (new describe "MY34g: ...").

## Cause

Not a punctuation rule. Two paths print the same bibliography entry differently:
- The Bibliography page renders `parts` from `citationParts()`, so a manual-required placeholder prints "[Manual bibliography entry required: Atlas of Tides]" with no full stop.
- The Markdown and PDF exports read `text` from `bibliography()`, which ran `end()` over the printed text. `end()` appends "." to anything not ending in a full stop, so the placeholder's "]" got ".".

The `end()` call is older than cc94462. What made the mismatch show up is the manual-required placeholder for an undated journal article with no journal name, added by T448 (MY34c, change b). That source now prints the placeholder in the bibliography, which the Atlas of Tides fixture in tests/research.spec.ts does. Before T448 it printed a full entry, so nothing hit `end()` with a placeholder.

## Fail-first output

`node_modules/.cache/personal-word-beta/MY34g-before.txt`. Test "keeps the manual bibliography placeholder without a trailing full stop in the export text" failed:
`Expected: "[Manual bibliography entry required: Atlas of Tides]"`
`Received: "[Manual bibliography entry required: Atlas of Tides]."`
The new note test (full placeholder, and unchanged short note `Brook, “Atlas of Tides.”`) passed before and after.

## Fix (src/research/citations.ts, bibliography())

If the entry is a manual-required placeholder (the `manualPlaceholders` set, same check as `needsManualNote`), `text` is the printed text as-is. Otherwise `end()` still applies. Manual bibliography text typed by the user is unchanged.

## Checks

- `npx vitest run src/research src/export`: 542 passed, 1 failed. The failure is the known endnotes-order test in src/export/document.test.ts. Output: `node_modules/.cache/personal-word-beta/MY34g-wide.txt`. No existing expectation changed.
- `npx tsc -b`: exit 0. No `.snap` file changed.
- Approved probe outputs: their `B:` lines use `formatCitation` (unaffected), and their ORDER lines contain no placeholder text, so they print the same.
- `tests/research.spec.ts` in test slot 2 (`scripts/test-slot.sh "T455 MY34g"`): 20 passed. Log: `node_modules/.cache/personal-word-beta/MY34g-e2e.log`.

## Flag for the coordinator

The same `text` change applies to every manual-required bibliography placeholder, not only the journal case. That includes thesis, newspaper, interview, media and chapter placeholders, which at cc94462 already exported as "...]." and now export as "...]" (matching their page line). No existing test or snapshot covered those, but their exported text does change. If you want only the journal placeholder changed, say so and I will narrow the check.
