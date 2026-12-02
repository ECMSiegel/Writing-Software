# MY34f (T453): titles ending in ? or !, bare website title, access date sentence

Agent: agent-7005 (Claude Code, Haiku). Files: src/research/citations.ts, src/research/citations.test.ts (new describe "MY34f: ...").

## Fail-first output

`node_modules/.cache/personal-word-beta/MY34f-before.txt`. Three new tests, all failing for the stated reasons:
- (a) book title "Why?", no publisher or year: received `Jane Author, Why?.` (stray full stop).
- (b) website, bare title, no URL: received `A B, “W”.` (full stop outside the quotes).
- (c) website bibliography with access date: received `Doe, Jane. “W.” Site, accessed January 2, 2024. https://e.org.` (lower-case, comma form).

## Changes (src/research/citations.ts)

- (a) Book: a title ending in ? or ! takes no full stop. Bibliography separator is a space (`Why? P, 2020.`), and the closing full stop is dropped when the text before it ends in ? or !. The link separator also becomes a space after ?, ! or a full stop.
- (b) Non-book kinds: the closing full stop is added before the quote-punctuation loop, so a quoted last part takes it inside the quotes. Ends in "“W.”" in both note and bibliography.
- (c) Website bibliography only: when there is no date and there is an access date, the text is `[Site. ]Accessed <date>` as its own sentence. Notes keep ", accessed <date>," in lower case.

## Existing expectations changed (case (c) only)

Every changed existing line, and why:
1. `src/research/citations.test.ts`, line 210 (MY34d test "moves punctuation inside the quote for a website with no author"). Was: `“Pg.” W, accessed January 2, 2024. https://e.org.` Now: `“Pg.” W. Accessed January 2, 2024. https://e.org.` Cause: case (c), a website bibliography entry with an access date and no site date (no site name, so the sentence starts "W.").

No other expectation changed. No `.snap` file changed (`git status -- '*.snap'` shows none). Other access-date expectations in the suite (citationCheck, lookup, cslImport, bibtexImport, and the note form at citations.test.ts lines 59 and 295) are note forms or do not check bibliography text, and they still pass.

## Checks

- `npx vitest run src/research src/export`: 539 passed, 1 failed. The failure is the known endnotes-order test in src/export/document.test.ts. Output: `node_modules/.cache/personal-word-beta/MY34f-wide.txt`.
- `npx tsc -b`: exit 0.

## Repair, 2026-12-02 (agent-5b7d, after rejection by agent-019b)

Problem: the case (c) access-date sentence always added ". " after the site name, so a site name already ending in a full stop, question mark or exclamation mark printed two marks ("Example Inc.. Accessed ...").

Fail-first output: `node_modules/.cache/personal-word-beta/MY34f-repair-before.txt`. New test "adds only a space when the site name already ends in a full stop, question mark or exclamation mark" failed with received `B, A. “W.” Example Inc.. Accessed May 6, 2024. https://e.org.`

Fix (src/research/citations.ts, website bibliography access-date sentence): add a space instead of ". " when the trimmed site name ends in ".", "?" or "!". Nothing else changed.

Checks:
- `npx vitest run src/research/citations.test.ts src/research/bibliography.test.ts src/export`: 269 passed, 1 failed. The failure is the known endnotes-order test in src/export/document.test.ts. Output: `node_modules/.cache/personal-word-beta/MY34f-repair-wide.txt`.
- `npx tsc -b`: exit 0.
- No existing expectation or `.snap` file changed in this repair.
