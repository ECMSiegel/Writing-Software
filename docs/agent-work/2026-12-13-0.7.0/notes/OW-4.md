# OW-4 (T1047) -- Comments stay attached when the last paragraph becomes a heading, list or quote
Agent `w2-opus-j` (Opus 5.5). CLAIMED, never VERIFIED: Chromium and WebKit browser preview and headless unit tests only, not the Mac app. Logs: `node_modules/.cache/personal-word-beta/v7/OW-4-logs/`. Base copies: `notes/approved/OW-4-base/` (OW-1 as approved).

## Progress
- 2026-12-16 15:20 claimed and started T1047 (owner's answer to #5570: yes). Base copies saved.
- Unit cases written and seen failing on the approved OW-1 code; guard removed; browser cases written (see below).

## What changed
- `src/editor/commentAnchors.ts`: the two-line guard in `withTrailingParagraph` (`if (priorDoc.lastChild?.type === paragraph) return undefined;` and its comment) removed; the function's comment names the OW-4 case. Nothing else. Saving, Undo and the editor untouched.
- `src/editor/commentAnchors.test.ts`: OW-1's case that recorded today's detach now expects the comment kept ("OW-4: a section saved ending in a paragraph keeps its comments when the edit turns its last paragraph into a heading"); new describe "OW-4: an edit that turns the last paragraph into a heading, list or quote" (9 cases).
- `tests/ow-comment-keep.spec.ts`: new describe "OW-4: the last paragraph becomes a heading, list or quote" (16 cases).

## Is removing the guard safe? (checked myself, not taken from the reviewer)
- Reasoning: with a saved document ending in a paragraph, `reach(transaction.before)` adds nothing (a paragraph already ends it), so the rebuild needs the edit to start exactly on the saved document; the edit's own steps are replayed and checked to end on its own document; the only thing added is one empty paragraph after the last block, which covers no text, and the result must equal the saved next document. So a comment is mapped only through the edit's real steps, exactly as on today's exact path; `madeIn` equals the saved document in this case. Everything else still falls to detach.
- Unit evidence: for heading, bullet list, numbered list and quote, each comment's status, stored quote and the words its anchor covers in the editor are checked after the change, after its Undo, after its Redo, and through the next typed edit; a comment whose own words go in the same edit detaches, the other stays.

## Routes covered in the browser (`tests/ow-comment-keep.spec.ts`, describe "OW-4: ...", window 2560 x 1415)
Section saved as "Intro one.", "After this comes the note.", "The very end."; comments on "note" and "end". Caret at the start of the last paragraph, then:
- heading: toolbar "Paragraph style" -> "Heading 2"; shortcut Cmd+Alt+2; typed "## ".
- bullet list: toolbar "Bullet list"; Cmd+Shift+8; typed "- ".
- numbered list: toolbar "Numbered list"; Cmd+Shift+7; typed "1. ".
- quote: toolbar "Block quote"; Cmd+Shift+B; typed "> ".
Each: the last two blocks become `<kind>, paragraph`; after the change, after Cmd+Z and after Cmd+Shift+Z, every stored comment is attached, keeps its stored quote, and its anchor covers exactly its own words in the editor.
- "a comment whose own words are cut while the last paragraph becomes a heading still detaches" ("very end" deleted, then Cmd+Alt+2): "note" stays on its word, "end" detaches.
- "deleting the empty last line after a table keeps the comments": after the first edit has saved the line, one Backspace on it changes nothing saved (the line cannot really go: TrailingNode puts it back in the same batch; blocks stay `paragraph, paragraph, table, paragraph`); both comments stay. In the first run a second Backspace deleted the "a" of "delta" (the caret had moved into the last cell) and that comment detached, which is right: its own words changed. The case now presses once.
- Keep as fragment as the first edit in a section ending in a table (OW-1 route, first run in a browser): "Intro one." goes to a fragment; "note" and "delta" stay attached on their words. Passes on OW-1's approved code too: no fault in OW-1.
- Same section in two panes: the app does not allow it (`openBeside` in `src/split.ts` refuses the entry already open; in the browser Cmd+click on the open section's row leaves one pane and no "right pane" editor). Passes on OW-1's code too. (First run asserted 0 `.split-pane`; the single writing pane is itself one, so the case was corrected to 1 and no right-pane editor.)

## Fail-first
- Unit, on OW-1's approved code (`unit-failfirst.log`): `Tests  9 failed | 43 passed (52)`: the changed OW-1 case and all 8 new route cases.
- Browser, OW-1's approved `commentAnchors.ts` built in my slot and restored right after the build (`cmp` identical; announced #5592, #5593) (`e2e-failfirst.log`): `13 failed` / `3 passed (1.6m)`: all 12 route cases (`after the change`) and the cut-words case (on OW-1's code "note" detached too); the three route checks above passed.

## Unit cases (`src/editor/commentAnchors.test.ts`)
- changed: "OW-4: a section saved ending in a paragraph keeps its comments when the edit turns its last paragraph into a heading" (was OW-1's "... keeps today's path ...", expecting detached).
- new, for heading, bullet list, numbered list, quote: "<kind>: comments stay on their own words through the change, its Undo and its Redo" (and the next typed edit; checks the root transaction really ends before the paragraph); "<kind>: a comment whose own words go in the same edit still detaches; the other stays".
- new: "deleting the empty last line after a table changes nothing that is saved, and the comments stay".

## Mac-only check
- In a section ending in a plain paragraph with a comment on its last words and one earlier: put the caret in the last paragraph and choose Heading 2, then Cmd+Z, then Cmd+Shift+Z; repeat with Bullet list, Numbered list and Block quote, and with "## ", "- ", "1. ", "> " typed at the start. Each time both comments stay in the Comments list (not detached) and "Go to passage" selects their own words.

## Document lines
None needed. For the limitations list, if wanted: "Comments stay attached when the last paragraph of a section is made a heading, list or quote."

## Final runs (the record)
- TSC `npx tsc -b`: `tsc=0`.
- UNIT `npx vitest run src/editor/mountRepair.test.ts src/app/writerBridge.test.ts src/editor/commentAnchors.test.ts` (`unit-final.log`): `Test Files  3 passed (3)` / `Tests  160 passed (160)`, 0 skipped.
- BUDGET + RATCHET + GUARDS (`guards-final.log`): `Test Files  5 passed (5)` / `Tests  38 passed (38)`. No budget number touched; `commentAnchors.ts` has no budget entry.
- Spec tsc (brief's command) on `tests/ow-comment-keep.spec.ts`: `spec-tsc=0`, no output.
- E2E Chromium: ow-comment-keep, comments, p07-hs-comment-item, p07-hs-comments, my-undo, output `v7/OW-4-final` (`e2e-final.log`): `Running 68 tests using 3 workers` / `68 passed (3.9m)` / `slot 1 released (OW-4) status=0`, 0 skipped (ow-comment-keep 36: OW-1's 20 + OW-4's 16).
- WEBKIT browser-identity + ow-comment-keep, output `v7/OW-4-final-wk` (`webkit-final.log`): `Running 37 tests using 2 workers` / `browser: webkit` / `37 passed (3.9m)` / `slot 1 released (OW-4) status=0`, 0 skipped.
- `plancheck.py --checks OW-4` is not used: OW-4, like OW-1, is not in CHECKS.md; the check list is the coordinator's message.
