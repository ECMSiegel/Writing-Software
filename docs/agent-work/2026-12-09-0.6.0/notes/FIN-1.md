# FIN-1 notes -- The documents say what 0.6.0 does (T779, w3-fin1)

Status: CLAIMED (document edits only; no code, no test written).

## What changed
- `docs/limitations.md`: page-view bullet rewritten (lists, quotes, code, tables split; per-page note space; Endnotes in page view); picture/table-row-taller-than-a-page bullet; Classic PDF engine wording; Zotero scope and gaps; Find and Replace; PDFs/backups; Redo (replaces "does not redo"); Endnotes, Page numbers, Contents, Colours and tables (caption sentence removed), Word import (rewritten), Sidebar picks, Cmd+End clause, native print line; new bullets: Citation rules not checked against the manuals, APA 7 gaps, APA 7 checks and exports, Switching to APA 7 does not move every citation, Typst PDF engine, Hebrew/Arabic search in Typst PDFs, Print, PDF viewer and Check quotations, Restore and backups, Zotero, Licences; new section "(c) Kept on purpose in 0.6.0"; one dated Part 2 entry.
- `docs/user-guide.md`: templates, Research step (APA previews, source forms, Zotero/BibTeX/RIS), Export (PDF engine row, Tab order), Bibliography/References, PDFs, File > Print (RP-21's wording), contents, endnotes, tables, Find and Replace, sidebar Escape, Undo/Redo, Backups + Restore; new part "Citation styles, PDFs and files (0.6.0)" (Citation styles incl. what switching does, The PDF viewer, Zotero/shortcuts/Word).
- `docs/architecture.md`: native print sentence, PDF table-header sentence, new section "0.6.0 additions (CLAIMED)".
- `docs/validation.md`: short "0.6.0 (CLAIMED)" section (W0-P build-time line, Mac-only checks pointer; no gate results, no link to files that do not exist yet).
- `README.md`: Chicago footnotes/APA 7, PDFs, Templates, Easy to get out bullets.
- `AGENTS.md`: one sentence (below).
- No card ids appear in the documents (checked by reading). Word-for-word note: lines were adapted, not pasted, where several notes chained.

## Fail-first
n/a: document edits (card). The coverage table is the check.

## Check output
- GUARDS (`npm test -- src/nativeControls.test.ts src/testEvidence.test.ts src/productName.test.ts`): 3 files passed, 33 tests passed.
- `grep -c "Reading room"` on every `docs/*.md` and `README.md`: 0 for every file (loop printed no non-zero file).
- Coverage table below: every card id with a notes file has a line or "none"; four card ids have no notes file (FIN-1 this file, FIN-3, FIN-5, FIN-6: not yet run).

## AGENTS.md: owner said "Edit AGENTS.md now" (replaces ruling 56)
Registered with `files add`. Copy of the file before my edit: scratchpad `AGENTS.before.md`; `diff` of that copy against the file afterwards shows exactly one line, 31, changed:

Before: `- Use documented Chicago 18 notes/bibliography guidance and official Turabian student-layout guidance. Instructor requirements may override layout. Keep limitations explicit.`
After:  `- Use documented Chicago 18 notes/bibliography guidance, official Turabian student-layout guidance and documented APA 7 (seventh edition) guidance. Instructor requirements may override layout. Keep limitations explicit.`

Mine in `git diff AGENTS.md`: only the hunk line pair for line 31. The other session's earlier hunks (the faux-bold sentence "text controls no longer grow" -> "do not grow" and the "Changed by the owner" -> "Make it yours" line) are not mine; their bytes are untouched.
Card says / file says: the card's example "the one on the shelved backups question" is not in `AGENTS.md`. I looked for sentences 0.6.0 makes false (print, backups, redo, PDF, page layout engines) and found none: "Editable page view and PDF/Word pagination use different layout engines" is still true with Typst. No rule changed in meaning.

## Differences and settled contradictions
- B3 newspaper page: AP-3 says "prints with p. in front", AP-4 and `src/research/apa/fixtures.ts` fixture 23 say without "p." (APA wants "p. B3"). Docs follow the fixture: without.
- PDF engine location: TY-12 says the Export menu, RP-21 says Settings. Code has both (`ExportMenu.tsx` row "PDF engine"; `settings/defs/pdfEngine.ts`, tab writing). Docs name both.
- Superseded by AP-24: AP-23's user-guide sentence and the second sentence of AP-8's. Chains used last-wins: RP-3 > RP-4, RP-5 > RP-6, RP-9 > RP-10, RP-20 > RP-21. AP-12's title-page line dropped (AP-13b).
- Not written (condition unmet): RP-18's extra caret sentence (needs the Mac-only check); ED-9's Edit-menu Redo line is written as "not checked".
- RP-10's note-space sentence is hedged ("may not be counted") because it depended on a note I could not confirm.
- Quote check and line-end hyphenation: the card names it; no note measures it. Written as "not tested".
- No stale line existed to remove for WD-2 (code-block/tab collapse), WD-4 (list bullets in table cells), WD-5 ("Un-named" author); the author field sentence was added to the kept list.
- CH-19's "old 'retains its imported fields' note is gone": the old note is not in the documents.
- I did not mark any limitation partly addressed (default rule): no note claimed a limitation gone for an unapproved card; all Wave 2 cards were done and the board shows no unapproved card.

## For FIN-3 (changelog; not my paths)
- CB-1: "A picture no longer turns into the 'Image' placeholder in one pane after the pane beside it is closed or changes section."
- AP-6 size note: the APA engine and style data appear twice in the build (worker chunk and main-thread fallback chunk), about 505 kB each.
- TY-1: the app grows about 42 MB (0.5.0 17 MB; about 59 MB measured on a work-in-progress build).

## For the coordinator
- CB-22: `HANDOFF.md` open decision "Remove the old worktrees" (a HANDOFF line, not a document).
- W0-P: owner's list: npm reports "2 moderate severity vulnerabilities" (not examined); the stray link is in the Trash as `node_modules-selflink-project13-2026-12-10`.

## Mac-only check
Reading only: open `docs/limitations.md` and `docs/user-guide.md` in a preview and confirm the new Typst, Print, PDF viewer and Citation styles paragraphs read correctly; the statements themselves are only as true as the cards' own Mac-only checks (CLAIMED).

## Document lines
None (this card writes the documents).

## Coverage table (card id -> where its line went, or "none")
| Card | Line |
|---|---|
| AP-0 | none |
| AP-1 | architecture (0.6.0 additions) |
| AP-2 | limitations (APA 7 gaps); particle/group-name caveat kept |
| AP-3 | limitations (APA 7 gaps; B3: AP-3 says 'p.' in front, AP-4 and fixture 23 say without; docs follow the fixture: without) |
| AP-4 | limitations (APA 7 gaps; B3: AP-3 says 'p.' in front, AP-4 and fixture 23 say without; docs follow the fixture: without) |
| AP-5 | limitations (APA 7 checks and exports) |
| AP-6 | limitations + architecture; build size note passed to FIN-3 list |
| AP-7 | limitations (APA 7 gaps); AP-10 also user guide (Citation styles) |
| AP-8 | user guide (Citation styles, templates) + limitations (APA checks and exports); its 'changes only the style' sentence replaced by AP-24's |
| AP-9 | none |
| AP-10 | limitations (APA 7 gaps); AP-10 also user guide (Citation styles) |
| AP-11 | limitations (APA 7 gaps); AP-10 also user guide (Citation styles) |
| AP-12 | user guide + References; its limitation line DROPPED (fixed by AP-13b) |
| AP-13 | none |
| AP-13b | applied: AP-12's title-page line not written |
| AP-14 | user guide (Citation styles); AP-15 limitation in APA gaps |
| AP-15 | user guide (Citation styles); AP-15 limitation in APA gaps |
| AP-16 | limitations (APA 7 checks and exports) |
| AP-17 | limitations (APA 7 checks and exports) |
| AP-18 | limitations (APA 7 checks and exports) |
| AP-19 | limitations (Word heading levels 4 and 5) + user guide (References layout) |
| AP-20 | limitations (Classic engine) + architecture |
| AP-21 | limitations (APA checks and exports) |
| AP-22 | architecture |
| AP-23 | limitations (no Remove button); its user-guide sentence SUPERSEDED by AP-24 |
| AP-24 | user guide (What switching to APA 7 does) + limitations (not-moved cases, ellipsis, comments, word count, snapshot failure, Read line) + architecture (Citation style: `apaMove`, the takeover and one-mutation switch; repair) |
| AP-G | none |
| CB-1 | none for documents; changelog line passed to FIN-3 list |
| CB-2 | none |
| CB-3 | none |
| CB-4 | none |
| CB-5 | none |
| CB-5b | none |
| CB-6 | none |
| CB-7 | none |
| CB-8 | none |
| CB-9 | none |
| CB-10 | none |
| CB-11 | none |
| CB-12 | none (kept-on-purpose list is in CB-23) |
| CB-13 | none (kept-on-purpose list is in CB-23) |
| CB-14 | none |
| CB-15 | limitations (Restore and backups) |
| CB-15b | none |
| CB-16 | architecture (Backups) |
| CB-17 | limitations (Restore and backups) |
| CB-18 | user guide (Backups: Restore) |
| CB-19 | limitations (Restore and backups) |
| CB-20 | none |
| CB-21 | none |
| CB-22 | not a document line: coordinator (HANDOFF open decision) |
| CB-23 | limitations (c) Kept on purpose + user guide lines are covered by CB-18; Step 4 'Export Font size is the editor size' written as a kept line |
| CH-0 | none |
| CH-1 | architecture |
| CH-2 | none |
| CH-3 | limitations (Citation rules not checked against the manuals) |
| CH-4 | limitations (Citation rules not checked against the manuals) |
| CH-5 | limitations (Citation rules not checked against the manuals) |
| CH-6 | none |
| CH-6b | limitations (Citation rules not checked against the manuals) |
| CH-7 | limitations (Citation rules not checked against the manuals) |
| CH-8 | limitations (Citation rules not checked against the manuals) |
| CH-9 | none |
| CH-10 | none |
| CH-11 | limitations (Citation rules not checked against the manuals) |
| CH-12 | none |
| CH-13 | none |
| CH-14 | none |
| CH-15 | user guide (step 3) |
| CH-16 | user guide (step 3) |
| CH-17 | user guide (step 3) |
| CH-18 | user guide (step 3) |
| CH-19 | user guide (step 3) |
| CH-20 | user guide (step 3) |
| CH-21 | none |
| CH-22 | none |
| CH-F1 | none |
| CH-F2 | none |
| CH-F25 | none |
| CH-Z1 | user guide (Zotero, shortcuts and small things) |
| CH-Z2 | limitations (Zotero refresh scope; the duplicate "Zotero (0.6.0)" bullet was dropped in the repair) |
| CH-Z3 | limitations (Zotero refresh scope; the duplicate "Zotero (0.6.0)" bullet was dropped in the repair) |
| CH-Z4 | limitations (Zotero refresh scope; the duplicate "Zotero (0.6.0)" bullet was dropped in the repair) |
| ED-1 | none (ED-7 notes none; search speed: no line) |
| ED-2 | limitations (existing dotted-I line kept) |
| ED-3 | none |
| ED-3b | none |
| ED-3c | none |
| ED-4 | user guide (Find) + limitations (Find and Replace) |
| ED-5 | user guide (Find) + limitations (Find and Replace) |
| ED-6 | user guide (Find) + limitations (Find and Replace) |
| ED-7 | none |
| ED-8 | user guide (Undo) + limitations (Redo) |
| ED-9 | user guide (Undo) + limitations (Redo) |
| ED-10 | none (ED-9's user-guide line used) |
| ED-10b | none |
| ED-11 | user guide (Shortcuts) |
| ED-11b | none |
| ED-12 | user guide (Export) |
| ED-13 | user guide (Shortcuts) |
| ED-14 | user guide (Shortcuts) |
| ED-15 | user guide (several rows) + limitations (Sidebar picks) |
| ED-16 | user guide (Shortcuts) |
| ED-16b | none |
| FIN-1 | no notes file |
| FIN-2 | none |
| FIN-3 | no notes file |
| FIN-4 | none |
| FIN-5 | no notes file |
| FIN-6 | no notes file |
| GATE-0 | none |
| GATE-1 | none |
| GATE-2 | none |
| GATE-2a | none |
| PV-1 | none |
| PV-2 | limitations (PDF viewer; Highlights; Restore) |
| PV-3 | none |
| PV-4 | limitations (PDF viewer; Highlights; Restore) |
| PV-5 | architecture (PDF highlights) |
| PV-6 | limitations (PDF viewer; Highlights; Restore) |
| PV-7 | user guide (The PDF viewer) |
| PV-8 | user guide (The PDF viewer) |
| PV-9 | user guide (The PDF viewer) |
| PV-10 | none |
| PV-11 | none |
| PV-12 | user guide (The PDF viewer) |
| PV-13 | user guide (The PDF viewer) |
| PV-14 | none |
| PV-15 | none |
| PV-16 | none |
| REPOINT-0 | none |
| RP-1 | architecture (Page view) |
| RP-2 | architecture (Page view) |
| RP-3 | limitations (page view line, last version of the chain) + architecture |
| RP-4 | limitations (page view line, last version of the chain) + architecture |
| RP-5 | limitations (page view line, last version of the chain) + architecture |
| RP-6 | limitations (page view line, last version of the chain) + architecture |
| RP-7 | limitations (page view line, last version of the chain) + architecture |
| RP-8 | limitations (page view line, last version of the chain) + architecture |
| RP-9 | limitations + user guide + architecture (RP-10 wording used; its note-count sentence hedged: 'may') |
| RP-10 | limitations + user guide + architecture (RP-10 wording used; its note-count sentence hedged: 'may') |
| RP-11 | limitations + user guide + architecture |
| RP-12 | none |
| RP-13 | none |
| RP-14 | limitations + architecture |
| RP-15 | limitations + architecture |
| RP-16 | none |
| RP-17 | none |
| RP-17b | none |
| RP-17c | none |
| RP-18 | NOT written: its extra sentence is conditional on Mac-only steps 1 and 3 matching Chromium (not run) |
| RP-19 | limitations + architecture |
| RP-20 | user guide (File > Print, RP-21 wording) + limitations (Print) |
| RP-21 | user guide (File > Print, RP-21 wording) + limitations (Print) |
| TY-1 | limitations (The Typst PDF engine) |
| TY-2 | none |
| TY-3 | none |
| TY-4 | limitations (The Typst PDF engine) |
| TY-5 | none |
| TY-6 | limitations (The Typst PDF engine) |
| TY-7 | limitations (The Typst PDF engine) |
| TY-8 | limitations (The Typst PDF engine) |
| TY-9 | limitations (The Typst PDF engine) |
| TY-10 | limitations (The Typst PDF engine) |
| TY-11 | limitations (The Typst PDF engine) |
| TY-12 | limitations (The Typst PDF engine) |
| TY-13 | none |
| TY-14 | none |
| TY-15 | limitations (Searching Hebrew and Arabic) |
| TY-16 | none |
| W0-1 | none |
| W0-2 | none |
| W0-3 | none |
| W0-4 | none |
| W0-5a | none |
| W0-5b | none |
| W0-6a | none |
| W0-6b | none |
| W0-7a | none |
| W0-7b | none |
| W0-8 | none |
| W0-9a | none |
| W0-9b | none |
| W0-10a | none |
| W0-10b | none |
| W0-11 | none |
| W0-12 | none |
| W0-B | none |
| W0-P | validation (build-time line); licences = FIN-2 (done); npm vulnerabilities/Trash link = owner list, passed to coordinator |
| W0-R | none |
| WD-1 | none |
| WD-2 | limitations (author field kept-on-purpose line; no stale 'Un-named', code-block, table-list line existed to remove) |
| WD-3 | none |
| WD-4 | limitations (author field kept-on-purpose line; no stale 'Un-named', code-block, table-list line existed to remove) |
| WD-5 | limitations (author field kept-on-purpose line; no stale 'Un-named', code-block, table-list line existed to remove) |
| WD-6 | none |
| WD-7 | none |
| WD-8 | none |
| WD-8b | none |
| WD-9 | limitations (Contents, Page numbers) + user guide |
| WD-10 | limitations (Contents, Page numbers) + user guide |
| WD-11 | none |
| WD-12 | none |
| WD-13 | none |
| WD-14 | limitations (Word import) |
| WD-15 | limitations (Word import) |
| WD-16 | none |
| WD-17 | limitations (Word import) |
| WD-17b | none |
| WD-18 | limitations (Word import) |
| WD-19 | limitations (Word import) |
| WD-20 | limitations (Word import) |
| WD-21 | limitations (Word import) |
| WD-22 | none |
| WD-23 | limitations (Word import) |

## Repair (w3-repair3, Opus, after w3-rev3's rejection of 2026-12-11)
Only the three documents below and this notes file changed; AGENTS.md was not touched by the repair.
1. `docs/architecture.md`, "0.6.0 additions", Citation style bullet: added `Footnote.apaMove` (optional, additive, in the research data, never an attribute of the editor's mark; records the punctuation, hopped quote, added space and mark count so switching back moves back exactly that) and that a style change rewrites entry text through the takeover (`takeOverProjectWrite` in `src/settings/store.ts`, registered by `src/settings/defs/citationStyle.ts`), which loads `src/research/apa/switchMove.ts` with `import()`, snapshots "Before switching citation style" only when something moves, and applies text and style as one project mutation (one revision, one undo entry); same style = no-op; a shown pane whose text moved remounts. Wording from `notes/AP-24.md` "Wiring as built"; names checked in code (`store.ts:83`, `citationStyle.ts:44`, `:53`, `:78`; `types.ts:108`).
2. `docs/user-guide.md`, Citation styles, "Choosing the style": "It changes the style, not your template or your notes." became "It does not change your template or the wording of your notes; switching also moves citations in the text (see below)."
3. `docs/architecture.md` native print paragraph: "Editor pages, DOCX and PDF still use three layout engines" became "The editor's pages, DOCX and each PDF engine (Classic and Typst) lay out pages their own way, and no page parity is promised." `docs/limitations.md`: the "Zotero (0.6.0)" bullet in (a) was dropped (it repeated "Zotero refresh scope").
Coverage table: AP-24 row now includes architecture; CH-Z2 to CH-Z4 rows point at "Zotero refresh scope" only.
Checks after the repair: GUARDS (`npm test -- src/nativeControls.test.ts src/testEvidence.test.ts src/productName.test.ts`): `Test Files 3 passed (3)`, `Tests 33 passed (33)`. `grep -c "Reading room"` on `docs/*.md` and `README.md`: no non-zero file. `grep -c "Zotero (0.6.0)" docs/limitations.md`: 0; "three layout engines" no longer in `docs/architecture.md`. Card-id scan of the three edited documents (python regex for AP/CH/CB/ED/PV/RP/TY/WD/W0 ids): none in any of them. CLAIMED.
