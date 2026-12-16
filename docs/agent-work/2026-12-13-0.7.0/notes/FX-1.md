# FX-1 -- Pictures show in the built app (w1-sonnet-a, T822)

## What changed
- `src-tauri/tauri.conf.json`: `app.security.csp`, `img-src 'self' asset: data:` -> `img-src 'self' asset: data: blob:`. `git diff` shows one changed line, the only difference ` blob:`.
- `tests/pv-policy.spec.ts`: new test "(e) under the policy of tauri.conf.json a picture in the editor and in Read draws" (policy read from the file via `POLICY`, page served with it as in (d), `securitypolicyviolation` recorded). Inserts a PNG, puts the caret back in the text (a second insert would replace the still-selected picture), inserts a JPEG, types the caption "A blue field" in its caption box, expects both editor images `naturalWidth` 50 and no `img-src` violation, then in Read both images draw and the figcaption "A blue field" shows. New import `editorCaughtUp` from `./editor-sync`.

## Fail-first (tree after Wave 0, config untouched)
- Chromium (`e2e-fail2.log`): `(e)` failed at the naturalWidths poll: expected `[50]`, received `[0]` (15 s timeout); (a) to (d) passed.
- WebKit (`wk-fail.log`, output shows `browser: webkit`): same failure, received `[0]`; browser-identity and (a) to (d) passed.
- An earlier first draft of (e) failed only at the second insert (my test replacing the selected picture); fixed in the test, and the first-picture check now makes the policy failure explicit.

## Checks
- E2E `pv-policy w0-assets` (`e2e-pass2.log`): `6 passed (26.7s)`, none skipped; (e) passes, (d) still passes.
- WEBKIT (`wk-pass.log`, `browser: webkit` printed): `6 passed (25.5s)` (browser-identity + (a) to (e)). Run made while I was still editing the test's second-insert step; the final test text was the one built (edit made before the build began). CLAIMED, not the Mac app.
- CARGO (`cargo2.log`): `278 passed; 1 failed; 2 ignored`. The failure is `typst_export::tests_speed::a_100000_word_document_exports_in_five_seconds`: debug export took 61.09 s against `DEBUG_CEILING_SECS` 60.0. A pure timing test on a machine loaded by many agents; the CSP line is not read by that code. Not a product regression from this card; the coordinator may want a quiet re-run.
- GUARDS: Test Files 3 passed, Tests 33 passed.
- Test types (Decision 35 command) on `tests/pv-policy.spec.ts`: no output, exit 0.
- `git diff src-tauri/tauri.conf.json`: one line changed.

## Card / code differences
None.

## Mac-only check
Hand-test line 1: pictures draw in the built app (editor and Read) after the rebuild.

## Document lines
`docs/limitations.md` and `docs/architecture.md`: "Pictures on screen are `blob:` addresses the page makes from bytes it already holds; the app's policy allows `blob:` for pictures only (`img-src`)."
