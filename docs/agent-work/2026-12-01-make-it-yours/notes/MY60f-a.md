# MY60f-a (T497): default zoom keys Cmd+= and Cmd+-

Owner answer (50). zoomIn and zoomOut in `src/actions/defs/view.ts` now have default chords `{ key: "=", meta: true }` and `{ key: "-", meta: true }`.

## What changed
- `src/actions/defs/view.ts`: one `defaultChord` line each for zoomIn and zoomOut. Nothing else in the file.
- `src/actions/zoomKeys.test.ts` (new): unit tests for the defaults, the hints (`⌘=`, `⌘-`), the key press resolving to zoomIn/zoomOut, and the native menu accelerators `Cmd+=` and `Cmd+-`.
- `tests/my-zoom-keys.spec.ts` (new): e2e check. Opens a new project, clicks the paper, presses Meta+= (100 to 125 %), Meta+- (back to 100 %), Meta+- (to 75 %). Reads the "Editor zoom" toolbar value.
- No change to `src/actions/menuModel.ts`, `src/native/menu.ts` or `src-tauri/src/menu.rs`: the mapping already passes `=` and `-` through (`nativeKey` regex in menuModel.ts). Checked against muda 0.20.0 (`src/accelerator/mod.rs`: `"EQUAL" | "="` and `"MINUS" | "-"` parse). `split_key_and_modifiers` splits on the last `+`, so `Cmd+=` and `Cmd+-` parse as Cmd plus the key. No Rust change needed.

## Clash checks (brief item 1)
- `RESERVED` in `src/shortcuts/store.ts` holds no `=` or `-` chord, so the reserved-key rule is not hit. The registry test "no rebindable default is a reserved chord" still passes.
- No other default chord uses `=` or `-` (grep of `src` for `key: "="` and `key: "-"`: none). The `keyed` uniqueness test still passes.
- The editor has no Mod-= or Mod-- binding (grep of `src` for `Mod-` and `Meta-`: none). The find bar has no such key.
- Shift+= (typed as "+") is a different chord and is not used. Cmd++ is not added as an alternate; the chord model has no alternates.

## Tauri and WebKit zoom hotkeys
- `src-tauri/tauri.conf.json` has no zoom setting and `src-tauri/src/` never calls `zoom_hotkeys_enabled`. Tauri 2.12.4 documents that this option (`src/webview/mod.rs:1115-1125`) injects a page-zoom polyfill for Cmd+-, Cmd+= and Cmd+Plus on macOS only when it is enabled. The app does not enable it, so no polyfill runs and the app's own action is the only handler. I did not read the builder's default value in source; the conclusion rests on the app never setting it.

## Tests, fail first
- Unit, before the fix (`npx vitest run src/actions/zoomKeys.test.ts`): 4 of 4 failed. Examples: `expected undefined to equal {key:"=",meta:true}`; `resolveChord` returned `null` for "="; the menu item had no accelerator. Output saved at `node_modules/.cache/personal-word-beta/T497-fail-unit.txt`.
- E2E, before the fix (doctored build: the two default lines removed, built in slot 2, file restored right after "built in"): `tests/my-zoom-keys.spec.ts` failed. `Expected: "125%" Received: "100%"`. Log: `node_modules/.cache/personal-word-beta/T497-fail-e2e.log`.
- After the fix: unit `npx vitest run src/actions src/shortcuts`: 11 files, 99 tests passed. E2E (slot 2, build then run): 19 of 19 passed across `tests/my-zoom-keys.spec.ts`, `my-palette.spec.ts`, `my-keys.spec.ts`, `my-defaults.spec.ts`, `my-pageview-action.spec.ts`. Log: `node_modules/.cache/personal-word-beta/T497-pass-e2e.log`.
- `npx tsc -b`: exit 0, no output.

## Specs that assumed no key by default
- Grep of `tests/` and `src/**/*.test.ts` for "no key by default", zoomIn, "Zoom in", "Zoom out", `Meta+=`, `Meta+-`: only `tests/my-palette.spec.ts:75-77` (checks the palette lists the two actions by name; still passes) and the new files. No spec asserted that zoom had no key. Nothing needed fixing.

## Screenshots
No visible layout change, so no screenshots. The e2e check reads the toolbar value instead.

## Hand-test line for T414 (real app)
In the built app, open any project, click in the text, press Command and = (zoom goes up one step, the "Editor zoom" box shows 125 %), then Command and - twice (it goes down to 100 % and then 75 %). The View menu lists Zoom in with Cmd+= beside it, and Zoom out with Cmd+- (the menu draws the key itself; the label is not changed).

## Plan differences
- None. The brief expected a menu mapping change; the existing mapping already handled `=` and `-`, so the menu needed no edit.

## Opus review, 2026-12-03

REJECT (one defect, small fix). Verified and need not be re-reviewed: view.ts diff vs wave4b base is the two defaultChord lines only; muda 0.20.0 (Cargo.lock:1900-1901) parses "Cmd+=" and "Cmd+-" (accelerator/mod.rs:202-226 rfind split, :297, :327) and maps Equal/Minus to "=" and "-" on macOS (accelerator/macos.rs:89, :117); nativeKey in menuModel.ts passes both, so no mapping change was needed (plan difference "no menu change" ACCEPTED); Tauri zoom hotkeys default false (tauri-runtime-2.12.2/src/webview.rs:532) and tauri.conf.json never enables them; no other default, RESERVED entry, editor keymap (no Mod-=/Mod--) or find bar uses = or -; palette shows hintFor (App.tsx:2704) which the unit test checks; vitest src/actions src/shortcuts src/settings 181/181 pass; tsc -b clean; fail-first logs real (unit 4/4 fail, e2e 125% vs 100% on doctored build).
DEFECT: saved keys are not protected against the new defaults. checkOverrides (src/shortcuts/store.ts:106-112, rebindableOnly) refuses a saved Cmd+= or Cmd+- on any other action because zoomIn/zoomOut are neither Format nor yieldsKey (store.ts:211-218), so it is silently dropped on load (readShortcuts store.ts:71-80), and updateShortcutSet "replace" (store.ts:274-275) refuses a whole key-set file that contains either chord. The T397 ruling (team/DECISIONS.md:123) introduced yieldsKey for exactly this: a default added later yields to a key the person saved. Spec item (1) named the key-set validator; only defaults were checked.
REQUIRED:
1. src/actions/defs/view.ts:17 and :20: add `yieldsKey: true` to zoomIn and zoomOut (same as src/actions/defs/find.ts:16).
2. src/actions/zoomKeys.test.ts: new test, shown failing on today's code (save the output): with saved override { toggleAppearance: { key: "=", meta: true } }, checkOverrides keeps it and refuses nothing, chordFor("zoomIn", kept) is undefined, resolveChord(Cmd+=, kept) is "toggleAppearance", and buildMenuModel gives zoomIn no accelerator; repeat for "-" and zoomOut. Then rerun vitest src/actions src/shortcuts src/settings and tsc -b; no e2e rerun needed unless the spec changes.
After the fix, Settings lets another action take Cmd+= or Cmd+- and Zoom then shows no key until given one (as Find does); the docs task should word it that way.
NOTES (not blocking): evidence level CLAIMED (native menu read from source, not run). T414 hand-test additions: one zoom step per press in the real app (menu accelerator and editor key handler must not both fire); Cmd+= with focus in the find bar or sidebar (preview handles it only in the editor since where:"editor"; natively the menu should catch it); the View menu items dimmed on the Projects page. Follow-up for the docs task: user-guide Actions line and the palette "no key by default" sentence in docs/limitations.md.

## Repair 1 (agent-20ec, Opus, 2026-12-03)

Fixes exactly the defect in the review above.
- `src/actions/defs/view.ts`: zoomIn and zoomOut now carry `yieldsKey: true` (same form as `src/actions/defs/find.ts:16`). Diff against the wave4b base is still only the two default lines, now `yieldsKey: true, defaultChord: { key: "=" | "-", meta: true },`.
- `src/actions/zoomKeys.test.ts`: new block "saved keys beat the zoom defaults", run for `=`/zoomIn and `-`/zoomOut. Test 1: a saved `{ toggleAppearance: { key, meta: true } }` gives `checkOverrides` refused `[]` with the override kept, `chordFor(zoom id, kept)` undefined, `resolveChord(Cmd+key, kept)` = `toggleAppearance`, and `buildMenuModel` (with the store set to kept) gives the zoom item no accelerator. Test 2: `updateShortcutSet({ type: "replace", ... })` with the same set: refused `[]`, applied 1, set written. yieldsKey covers the key-set file path because "replace" goes through the same `checkOverrides`. The test resets the store with `setShortcutOverrides({})` after each case.

Fail first, on the code before the fix: `npx vitest run src/actions/zoomKeys.test.ts` gave 4 failed, 4 passed (8). All four new tests failed at the first check with refused = `["toggleAppearance: That shortcut is taken by Zoom in."]`, so that saved key would have been dropped on load and a key-set file holding it refused as a whole. Output: `node_modules/.cache/personal-word-beta/T497-repair-failfirst.txt`. (The later checks in test 1 were not reached in that run; on that code `chordFor` would also have returned the default.)

After the fix:
- `npx vitest run src/actions src/shortcuts src/settings`: 18 files, 185 tests passed (181 before plus the 4 new ones).
- `npx tsc -b`: exit 0, no output.
- `tests/my-zoom-keys.spec.ts` through the slot (slot 2, build then run): 1 passed, slot released status=0. Log: `node_modules/.cache/personal-word-beta/T497-repair-e2e.log`.

What the person sees now: Settings lets another action take Cmd+= or Cmd+-, and Zoom in or Zoom out then has no key (and no menu key) until given one, just like Find. The docs task (T500) should word it that way.
Evidence level: CLAIMED (unit and preview only; native menu not run).
Plan differences: none.

## Opus review (re-review after Repair 1), 2026-12-03

APPROVE (Repair 1). view.ts diff vs wave4b base is only the two lines `yieldsKey: true, defaultChord: { key: "=" | "-", meta: true }` on zoomIn (:17) and zoomOut (:20), same form as find.ts:16. zoomKeys.test.ts "saved keys beat the zoom defaults" covers every required check for both keys. Fail-first output real (4 new tests failed at refused = ["toggleAppearance: That shortcut is taken by Zoom in/out."]). Later assertions reasoned out on code without yieldsKey: kept==saved fails (entry deleted); chordFor(zoom, kept) fails on its own (store.ts:134-143 yields only for Format or yieldsKey, so it returns the default even with the saved set); menu accelerator fails on its own (menuModel.ts item() uses the same chordFor, giving "Cmd+="/"Cmd+-"); test 2 applied/written fail with refused. One assertion cannot catch a missing yieldsKey: resolveChord(Cmd+key, kept) returns toggleAppearance either way because stored overrides are matched first (store.ts:163-171); it only guards that ordering, which is fine. vitest src/actions src/shortcuts 11 files 103/103 pass; tsc -b exit 0. No required changes. NOTES: evidence CLAIMED (native menu not run); T414 hand-test and docs (T500) wording as in the first review stand.
