# MY34e (T450): citations never print empty slots

Agent: agent-0e9d (Claude Code, Haiku). Files: src/research/citations.ts, src/research/citations.test.ts (new describe "MY34e: no empty slots").

## Fail-first output

`node_modules/.cache/personal-word-beta/MY34e-before.txt`. Two new tests, both failing for the stated reasons:
1. Book with neither publisher nor year, with an editor: received `Jane... J E, ed., T (), 5.` (empty parentheses). The bibliography case (`Edited by J E. .`) is in the same test and fails on the same line before it is reached.
2. Website with no site name, date or access date: received `“W,” , https://e.org.` (empty comma slot).

## Changes (src/research/citations.ts)

1. Book: the parentheses are printed only when publisher or year is non-empty. The bibliography drops the ". " before an empty publisher/year, so no stray " .". With an editor and no publisher/year it prints "Edited by J E." Only-one-of-the-two keeps its parentheses as before.
2. Website: the website part (", " + text, or ". " + text in bibliography) is pushed only when its text is non-empty.

## Checks

- `npx vitest run src/research/citations.test.ts src/research/bibliography.test.ts src/export`: 265 passed, 1 failed. The failure is the known endnotes-order test in src/export/document.test.ts. Output: `node_modules/.cache/personal-word-beta/MY34e-wide.txt`.
- No existing expectation or `.snap` changed.
- `npx tsc -b`: exit 0.
- Test covers: editor and no-editor bare books, plain bare book, year-only book. A publisher-only book takes the same path as year-only; no separate test added.
