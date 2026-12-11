# FIN-2 -- Licence notices for the three new libraries (T778)
Worker w3-fin2 (Sonnet). Everything here is CLAIMED.

## What changed
- `THIRD_PARTY.md`: counts updated (npm 254 -> 268, production 99 -> 113; Cargo 456 -> 636, as `docs/dependency-licenses.json` already says), and a new section "Added for 0.6.0" (citeproc under AGPL 3 or later; apa.csl and locales-en-US.xml CC BY-SA 3.0 with credit; pdfjs-dist Apache-2.0; Typst crates; fonts).
- `src-tauri/resources/THIRD_PARTY_NOTICES.txt`: the same facts plus the 180 new crates, name / version / licence (script from `cargo metadata --offline` against `ee7ff8a:src-tauri/Cargo.lock`).
- `src-tauri/resources/licenses/citeproc-2.5.0-LICENSE.txt` and `pdfjs-dist-6.5.438-Apache-2.0.txt`: verbatim copies of the packages' LICENSE files (registered on T778 with `files add`; not in the card's file list, added because the file already keeps copied texts there).
- `docs/dependency-licenses.json`: NOT edited. W0-P regenerated it (citeproc, pdfjs-dist, @napi-rs/canvas and 180 crates are in it; 636 cargo packages, 0 missing licence metadata). Checked: all 296 crates in the Typst closure are in it.

## Findings
- Licences of the 180 new crates: MIT OR Apache-2.0 62; MIT 29; Apache-2.0 OR MIT 29; Apache-2.0 18; MIT/Apache-2.0 12; Unicode-3.0 9; and smaller groups (BSD-2/3, Unlicense, Zlib, 0BSD OR CC0, Apache-2.0 OR BSL-1.0, ...). Script search for GPL, LGPL, MPL, unknown: none. So no "must ask" stop. (The five old MPL-2.0 crates are not new and are not in the Typst closure.)
- Style file changes: none. SHA-256 of both files equals `SOURCE.md`; one commit in git log (96481de); no patched copy beside them. Share-alike is not triggered by any change.
- Fonts: the Typst engine bundles none. `typst-assets` 0.15.1 resolves with features `[]` (its `fonts` feature is off); `src-tauri/src/typst_export/fonts.rs` loads fixed Mac system files at run time. It does compile ICC profiles (CC0) and ICU CJK data; mentioned in the notices. pdfjs-dist `standard_fonts`/`cmaps`: not imported (PV-2 note), mentioned.
- citeproc's LICENSE file is a 22-line grant (CPAL or AGPL 3+), no AGPL text; the notice points to gnu.org. Its lockfile field says "CPAL-1.0 OR AGPL-1.0", the file says AGPL 3 or later.

## Fail-first (greps on the untouched files, `git show HEAD:<file> | grep -c`)
THIRD_PARTY.md affero: 0; THIRD_PARTY_NOTICES.txt affero: 0; THIRD_PARTY.md "CC BY-SA": 0.

## Acceptance check (after)
json load exit 0; `grep -c -i affero`: THIRD_PARTY.md 1, THIRD_PARTY_NOTICES.txt 2; `grep -c "CC BY-SA" THIRD_PARTY.md`: 1.

## Mac-only check
None. The built app's bundle (does `Resources/licenses/` carry the two new texts) is for FIN-5 to look at; not checked here.

## Document lines
None further. The "not legal advice" wording is kept; the existing text that the built app's notices are unverified still stands.
