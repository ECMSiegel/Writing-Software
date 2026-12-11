# FIN-4 -- The hand-test sheet (w3-fin4, Sonnet)

## What changed
Created `docs/agent-work/2026-12-09-0.6.0/HANDTEST.md` (CLAIMED, not VERIFIED): 136 numbered lines in the form of the 0.5.0 final-polish sheet. Sources: the "Hand-test lines" section of all nine part files and every "Mac-only check" body in `notes/*.md` (collected with a python3 script). Order: first launch, then the Mac-only group (PDF viewer in the web view; pictures; Typst and its sample in Preview with the Arabic/Hebrew searches and the copy test; the print dialog; page view at zoom 50/100/150 with split list, quote and table; Word files in Word; APA worker, typing speed, no remount), then screens (Settings, editor/find/undo, Chicago sources, APA, backups/Projects page). Each line has what to do, where, what a pass looks like and card ids. AP-24's line is the final wording from `notes/AP-24.md` (line 121). Named checks included as their own lines: RP-18 (45), Question A pictures (15), RP-20 Print panel with the macOS 26 risk (31-33), the APA worker under the content policy (61), typing speed with 50 citations (62), AP-10 no remount (63). Every check names a fresh project the sheet tells the owner to create (HT Old, made in 0.5.0 before the update; HT Chicago, HT APA, HT Long), or makes its own throwaway project, or falls under the sheet's stated default (a line naming no project uses HT Chicago); lines using backups or imports say "a COPY"; the Zotero line changes and deletes only two throwaway Zotero items. Each line judged by look, feel, Word or Preview carries its own "(owner's eye)" mark. A "Not hand-testable" list closes the file.

## Acceptance (coverage check, same script in both runs)
Script `/private/tmp/claude-502/s/133683773634/scratchpad/cov.py` (ids = every `#### <id> --` heading in PLAN-*.md plus FIN-1..6 and AP-24; an id counts if it appears as a whole word in HANDTEST.md):
```
ids = FIN-1..6 + AP-24 + re.findall(r'^#### (X-Y) --', each PLAN-*.md)
missing = [i for i in ids if not re.search(r'(?<![\w-])'+re.escape(i)+r'(?![\w-])', text)]
print('missing:', ', '.join(missing) or 'none')
```
Fail-first (file moved aside, same script): `ids: 196 missing: AP-0, AP-1, AP-10, AP-11, ... (all 196)`.
With the file: `ids: 196 missing: none`.

## Mac-only check
The whole sheet is the Mac-only check; nothing was run in the app.

## Document lines
None.

## Differences card vs code
None. Notes: the bare ids CB-15b, ED-3b, ED-3c, ED-10b, ED-11b, ED-16b, RP-17b/17c, CH-6b, CB-5b, WD-17b, AP-13b are not part-file headings; they appear in the sheet anyway. The Word fixture list (`code.docx` etc.) and `TY-15-rtl-sample.pdf` paths come from the part files; not checked on disk.

## Repair (w3-repair3, Opus, after w3-rev3's rejection of 2026-12-11)
Only `HANDTEST.md` and this notes file changed. Numbers below are the NEW line numbers (after item 7).
1. Fresh projects only: new setup bullet **HT Old**, made in the 0.5.0 app before 0.6.0 is installed (Chicago template, three sections, a footnote, a picture, a book and a website cited; Word and PDF exported from 0.5.0 and kept). Line 0 opens HT Old (look only); line 69's second sentence is HT Old; line 100 exports HT Old and compares with the kept 0.5.0 files; line 113 (snapshot guard) does the same page by page. Line 98 duplicates HT Long about ten times and deletes the copies afterwards (the "about 50 large projects" sentence is gone: it needed a real library). Line 135 uses HT Chicago. Also, so the claim in "What changed" is true: the safety paragraph now says a line naming no project (or saying "a project"/"a Chicago project"/"another project") uses HT Chicago (HT APA as the second); line 125 opens HT Chicago and HT APA; line 130 makes and deletes its own long-named throwaway project.
2. Zotero (line 112): first adds two throwaway items "HT Zotero A" and "HT Zotero B" in Zotero; changes and deletes only those (B is cited in a footnote before it is deleted; A is deleted afterwards). The first refresh still reads the library (reading changes nothing in Zotero).
3. HT APA bullet: adds a book by Tunde Okafor (2019) and a journal article by Mara Adler (2021), each cited once with Cite here. Line 66 now says to type 42 in the Okafor citation card's Page box (the card's "Page" field, `CitationCard.tsx`) before expecting "(Okafor, 2019, p. 42).".
4. Line 63's last sentence replaced with AP-24's behaviour (notes/AP-24.md "Wiring as built"): the switch is a separate undo step, one Cmd+Z after clicking a sidebar row undoes style and text together (points to line 121); a pane whose text the switch moved reloads, so Cmd+Z in the text no longer reaches typing from before the switch (expected). No promise of typing undo across a switch that moved text.
5. "(owner's eye)" moved from the headings 1c, 1e, 1f onto each line: now on 3, 14, 18, 19, 21, 22, 25, 34-40, 46, 48-60, 62, 66, 71, 73, 132.
6. Line 33 rewritten: asks for the macOS version; says a crash or freeze while the Print panel opens on macOS 26 is the known risk (RP-20 step 4, U7) and to report it with the version; the Preview fallback is its own sentence.
7. Numbering is continuous 0-135 (old 101-125 became 100-124, old 127-137 became 125-135). References updated: AP-24 = line 121 (sheet line 63 and "What changed"); RP-18 45, Question A 15, RP-20 31-33, APA worker 61, typing 62, no remount 63 did not move.
8. "Not hand-testable" no longer lists WD-12, WD-16, ED-11b, ED-16b, PV-15 (lines 55, 58, 95, 96 and 6 test them; checked by script: WD-12 [55], WD-16 [58], ED-11b [95], ED-16b [96], PV-15 [6]). Line 74 reads "HT Chicago: type a few lines, ..." (no "start a new project").

Coverage one-liner re-run (script `/private/tmp/claude-502/s/133683773634/scratchpad/cov-fin4.py`, same rule as above: FIN-1..6 + AP-24 + every `#### <id> --` heading of PLAN-*.md, whole-word match):
```
$ python3 cov-fin4.py HANDTEST.md
ids: 196 missing: none
```
The check still fails when it should: on a scratch copy with the "Not hand-testable" list cut off it prints `ids: 196 missing: AP-0, AP-2, AP-4, AP-5, AP-7, CB-11, CB-20, CB-21, CB-22, CB-23, CB-6, FIN-1, FIN-2, FIN-3, FIN-4, FIN-6, W0-B, W0-P`.
Numbering check (script): 136 numbered lines, numbers 0..135 with no gap.
Nothing was run in the app; the sheet stays CLAIMED.
