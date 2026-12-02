# MY34d (T449): Chicago 18 punctuation fixes in citation printing

Agent: agent-abec (Claude Code, Haiku). Files: src/research/citations.ts, src/research/citations.test.ts (new describe block "MY34d" at the end), this notes file.

## Fail-first output

Saved in `node_modules/.cache/personal-word-beta/MY34d-before.txt`. Four new tests, all failing for the stated reasons (25 tests, 4 failed, 21 passed):
1. Website bibliography, n.d.: received `Doe, Jane. “W.” Site, n.d.. https://e.org.`
2. Website with no author: received `“Pg”, W, accessed January 2, 2024, https://e.org.` (comma outside the quote)
3. Two names: received `Smith, Jane and John Doe. Title. Press, 2020.` (no comma before "and")
4. Author plus editor book: received `Jane Author, Title (Press, 2020), 5.` (editor missing)

## Changes (all in src/research/citations.ts)

1. n.d. double stop. The website bibliography URL separator is a space, not ". ", when the website text already ends in a full stop. Scoped to website bibliography only.
2. Author-less website. The quote-punctuation loop starts at index 0 for websites (index 1 for every other kind, as before). For a website with an author, index 0 is the author part and never starts with a quote, so authored websites are unchanged.
3. Two names in a bibliography. `authors()` takes a `serial` flag; with two names and `serial` it joins with ", and ". Notes never pass it. `leadingName()` takes the same flag; `citationParts` passes `bib`. The `bibliography()` sort key does not pass it, so sort order is unchanged (a comma there would have changed order against names sharing a given-name prefix).
4. Author plus editor book. Full note: `, ed. John Editor (Press, 2020)` (`eds.` for two or more). Bibliography: `Edited by John Editor.` before the publisher. Only when the book has both an author and an editor. Short note unchanged. Chapters use a different function and are untouched.

## Checks

- `npx vitest run src/research/citations.test.ts`: 25 passed (after fixes).
- `npx vitest run src/research src/export`: 514 passed, 1 failed. The failure is the known endnotes-order test (`src/export/document.test.ts`, "places PDF endnotes after a two-section body and groups them under section titles"). Output saved in `node_modules/.cache/personal-word-beta/MY34d-wide.txt`. The endnoteImport timing test passed this time.
- No existing test expectation changed and no `.snap` file changed (`git status -- '*.snap'` clean for src/research and src/export). No existing expected line needed editing, so no changed-line list to report.
- `npx tsc -b`: exit 0, no errors.
- No browser run; no CSS touched.

## Noticed, not changed (outside the four cases)

- A journal article with no author still prints the comma outside the closing quote (`“Article”, Journal ...`), because the loop still starts at index 1 for non-websites. Same defect class as case 2; left alone because the brief limits the change to websites.
- Bibliography sort with two names uses the old key (no serial comma), so order is unchanged.

## Repair, 2026-12-02 (agent-5370, after rejection by agent-18aa)

Fail-first output: `node_modules/.cache/personal-word-beta/MY34d-repair-before.txt`. Five new tests in a "MY34d repair" describe block, all failing for the stated reasons:
1. Author plus two editors, note: received `Jane Author, T, eds. J E and K F (P, 2020), 5.`
2. Journal, no author: received `“Art”, J 1 (2020): 5.`
3. Author-less website titled "Why?": received `“Why?,” W, https://e.org.`
4. Book with n.d. and URL, bibliography: received `Bee, Ann. Book. P, n.d.. https://e.org.`
5. Chapter with two authors, bibliography: received `One, Ann and Bob Two. ...` (no serial comma)

Changes (src/research/citations.ts):
1. Author plus editors in notes always uses "ed." (no plural). The "eds." form stays only for an editor-led book with no author, where the editors are the lead name.
2. The quote-punctuation loop starts at index 0 for every non-book kind (books never ran it).
3. Inside that loop, a quoted title ending in ? or ! takes no comma or full stop; the following comma or full stop is dropped.
4. The URL separator after a part ending in "." is a space, for any kind in the bibliography (website condition dropped).
5. Serial comma for two names in the chapter bibliography and in the thesis, newspaper, interview and media bibliography. Notes never pass it; the sort key does not pass it.

Changed existing expectations: none. Test results after the repair:
- `npx vitest run src/research/citations.test.ts src/research/bibliography.test.ts src/export`: 259 passed, 1 failed. The failure is the known endnotes-order test in src/export/document.test.ts. Output: `node_modules/.cache/personal-word-beta/MY34d-repair-wide.txt`.
- No `.snap` file changed.
- `npx tsc -b`: exit 0.

Note on item 5 for the thesis, newspaper, interview and media lines: those printers only run when the source has exactly one author, so the serial flag has no visible effect there today. It is passed for consistency, so a two-name case would print correctly if one were ever allowed. No test for those kinds was added, because they cannot reach a two-name case.
Not changed (noted by reviewer, out of scope): author-less book with editor but no publisher or year prints "()", and a website with no site name and no date prints "“W,” , ".
