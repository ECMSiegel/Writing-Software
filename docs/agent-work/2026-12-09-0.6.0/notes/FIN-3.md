# FIN-3 notes -- Version 0.6.0 and the changelog (T781, w3-fin3)

Status: CLAIMED (version lines, changelog section, ROADMAP line). No commit.

## What changed
- `package.json`: version 0.5.0 -> 0.6.0 (line 3 only).
- `package-lock.json`: the two version fields of this package (`""` root entry, top-level version). Nothing else.
- `src-tauri/tauri.conf.json`: version line 4 -> 0.6.0.
- `src-tauri/Cargo.toml`: package version (line 3) -> 0.6.0.
- `src-tauri/Cargo.lock`: only the version line of the `folio` package entry (line 1161) -> 0.6.0.
- `docs/changelog.md`: new "## 0.6.0" section at the top (above 0.5.0): intro line with plan link and CLAIMED note; "### Everything in 0.6.0" with one plain line per Definition-of-done item (1 to 12), the three approved Chicago changes (PLAN open question 4), and AP-24's switch move.
- `ROADMAP.md`: item 2 of "Reliability and interchange first" updated: the "legacy exporter is the only path" statement is marked closed in 0.6.0 (CLAIMED) for File > Print and the Typst engine; the exact PDF preview (Q004) is left open.
- Not changed: saved-data versions, library.json version, any other field.

## Fail-first
`grep -c '"version": "0.6.0"' package.json src-tauri/tauri.conf.json` before the edit:
```
package.json:0
src-tauri/tauri.conf.json:0
```

## Check output
- grep after the edit: `package.json:1`, `src-tauri/tauri.conf.json:1` (log in the node_modules cache, FIN-3-logs).
- UNIT `npm test -- src/productName.test.ts`: 1 file passed, 31 tests passed (`FIN-3-logs/unit.log`).
- TSC `npx tsc -b`: exit 0 (`FIN-3-logs/tsc.log`).
- CARGO (Decision 10 command, slot 1, background): `FIN-3-logs/cargo.log`, see "CARGO result" below.

## CARGO result
`scripts/test-slot.sh --slot1 "FIN-3" -- cargo test --locked --offline --manifest-path src-tauri/Cargo.toml --jobs 1 -- --test-threads=1`, log `FIN-3-logs/cargo.log` read in full (310 lines): `Compiling folio v0.6.0`; `test result: ok. 276 passed; 0 failed; 2 ignored`; doc-tests 0; `CARGO_EXIT=0`; slot 1 released 16:37:19. 0 errors. Warnings are dead-code warnings in `src/health.rs` and similar, not from this card.

## Mac-only check
Open the rebuilt Writing Software app (not done here: nobody builds the app in this batch) and confirm the About or version text reads 0.6.0. CLAIMED until then.

## Document lines
None (this card is the version and changelog itself).

## Repair (w3-repair3, Opus, after w3-rev3's rejection of 2026-12-11)
Only `docs/changelog.md`, `ROADMAP.md` and this notes file changed; the version lines were not touched again.
1. `docs/changelog.md` 0.6.0 now follows 0.5.0's form: `### Highlights` (seven short user-facing bullets: APA 7 and the switch, the PDF viewer, Check quotations, the Typst engine, page view splitting lists/quotes/tables, File > Print, Restore from a backup) above `### Everything in 0.6.0`, and the "Plan ... CLAIMED" line moved under `### Everything in 0.6.0`, as in 0.5.0. What's new (`changelogHighlights` in `src/updates/changelog.ts`) reads the bullets between `### Highlights` and the next heading, so it shows those seven and not the plan line. **The Highlights wording is a draft for the owner to change.**
2. `ROADMAP.md`, marked in the same "0.6.0 (CLAIMED)" style, rest left: item 2 gains "also advances complex-script shaping: the Typst engine shapes Hebrew and Arabic (the legacy exporter still refuses them)"; item 5 gains "`App.tsx` and `Writer.tsx` were split into files under `src/app`, and a size-ratchet test fails if either grows"; "2026-10-25 beta board" > Still open: "Zotero refresh polling (0.6.0, CLAIMED: the panel notices Zotero changes while connected) and real-Zotero testing" (real-Zotero testing stays open).
3. Changelog line 2 now reads: "Switching to APA moves each in-text citation that sits after a full stop or comma (or a semicolon or colon) to just before it, and switching back moves only what was moved; some citations stay where they are (see the limitations). The move is one undo step, taken after a snapshot." The semicolon/colon clause is from the code (`PUNCTUATION = [".", ",", ";", ":"]` in `src/research/apa/switchMove.ts:17`).
Checks after the repair: `npm test -- src/updates src/productName.test.ts`: `Test Files 3 passed (3)`, `Tests 46 passed (46)`. No code or version file changed, so TSC and CARGO were not re-run (their earlier results above stand). CLAIMED.
