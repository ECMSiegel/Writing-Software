# MY16b (T439) -- menu bar repairs, agent-d8eb (Sonnet)

State: CLAIMED (nothing was launched; the native menu is untested by hand).

## Done, by audit number
1. Quit: `menu.rs` no longer uses `PredefinedMenuItem::quit`. `quit` is an ordinary item (Cmd+Q) and `on_menu_event` calls `app.exit(0)`, which raises `RunEvent::ExitRequested` (lib.rs:429) -> `folio:quit-requested` -> flush -> `finish_quit`. Not sent to the page as `folio:menu`.
2. Standard items: model has `system.services/hide/hideOthers/showAll` (app menu) and `system.minimize/zoom/closeWindow/fullscreen` (Window); Rust maps them to `PredefinedMenuItem::{services,hide,hide_others,show_all,minimize,maximize,close_window,fullscreen}`; Window is set as the NSApp windows menu.
4. `go.ts`: `openSettings` has `menuLabel: "Settings..."` and Cmd+comma; `menuModel.ts` uses `item()` for it unchanged. DIFFERENCE FROM AUDIT: Cmd+comma is in `RESERVED` (store.ts:35), so a rebindable default fails `registry.test.ts` "no rebindable default is a reserved chord". It is declared `fixedChord: true, listFixed: true` (shown in Settings > Shortcuts as "Not editable", seen by clash checks, page keydown handler skips it so only the menu key fires). So "a rebind is ignored" cannot happen; it cannot be rebound.
5. `MenuBridge.tsx`: `ctx` out of the effect deps (ref only); `createMenuSender` (menuModel.ts) skips a model equal to the last sent; a no-deps effect asks for a (rAF-coalesced) rebuild after each App render, which costs only JS now.
6. `accelerator()`: no Cmd/Ctrl -> no accelerator (label only; Shift+Enter "Insert page break" shows no key in the menu bar); Space written `Space` (muda names checked in muda 0.20.0: Enter, Tab, Escape, Backspace, Delete, ArrowUp... all valid as written).
7. `menu.rs`: pure `plan_item` / `action_ids` (no AppHandle) with 3 cargo tests (count, roles, accelerators, quit plain, ids sent to page).

## NOT done: item 3 (Settings on the Projects page) -- needs files not on T439
`openSettings` in go.ts already has no project guard. The break is in two files I do not hold. Exact change:
- `src/App.tsx` (appCtx, ~line 2355): add `const [librarySettingsRequest, setLibrarySettingsRequest] = useState(0);` and change
  `openSettings: (tab) => { if (!project) { setLibrarySettingsRequest((n) => n + 1); if (tab) openSettingsTab(tab); return; } goTo("settings"); if (tab) openSettingsTab(tab); }`
  and pass `settingsRequest={librarySettingsRequest}` to `<ProjectLibrary ...>` (~line 2477).
- `src/components/ProjectLibrary.tsx`: prop `settingsRequest?: number` (props at ~line 101) and, next to `settingsOpen` (line 118),
  `useEffect(() => { if (settingsRequest) setSettingsOpen(true); }, [settingsRequest]);`
- Browser spec (owner of tests/ file to add): Projects page, Shift+Cmd+P, "Go to Settings", Enter, the Settings body (ModalFrame title "Settings") is visible; also Cmd+comma needs no page handler (menu key only).

## Other notes
- Quit's label "Quit Personal Word" and the new system labels are still typed in menuModel.ts (they are not actions); only the key of Quit (Cmd+Q) is typed there too. Left as it was.
- `src/settings/store.test.ts` "every def file's settings..." (pageGeometry.ts) fails: another task, not mine.
- Note not done (non-blocking in audit): Print error catch.

## Fail first
Before the change: `npx vitest run src/actions/menuModel.test.ts` -> 6 failed | 5 passed (log node_modules/.cache/personal-word-beta/T439-fail-first.log): standard items, Settings from action, no-Cmd key, Space, createMenuSender x2 ("createMenuSender is not a function").
Rust: see section below.

## Owner hand check for Quit (built app, `npm run tauri build`)
1. Open a project and a section. Type a new word, then press Cmd+Q at once (or Personal Word > Quit Personal Word).
2. Open the app again and the same section: the word is there. Repeat choosing Quit with the mouse from the menu bar.
3. Also check Window > Close Window (Cmd+W) after typing, same result; and Personal Word > Hide, Services; Window > Minimize, Zoom.
Rust: cargo test full 132 passed (log node_modules/.cache/personal-word-beta/T439-cargo-full.log); menu tests 4 passed. Rust fail-first not shown (the pure functions did not exist before; menu.rs only had the JSON-parse test).

## Opus review, 2026-12-02 (T439): REJECT
Quit mechanism is sound (read, Tauri 2.12.4 / tauri-runtime-wry 2.12.2): `AppHandle::exit(0)` (app.rs:581) -> `request_exit` -> `proxy.send_event(Message::RequestExit(0))` (runtime-wry lib.rs:2597) -> handled at lib.rs:4300 as `RunEvent::ExitRequested { code: Some(0) }`; `prevent_exit` is ignored only for `RESTART_EXIT_CODE` (app.rs:90), so our handler (src-tauri/src/lib.rs:429) prevents it and emits `folio:quit-requested`; `finish_quit` sets ExitAllowed and its own `exit(0)` passes. (runtime-wry lib.rs:3189 "cannot handle RequestExit on the main thread" is not reached: the 4300 arm matches first.)
Required:
1. An accelerator muda cannot parse fails the whole menu. `parseChord` keeps shifted punctuation as typed (Shift+Cmd+/ -> "?", Shift+Cmd+= -> "+", ":" "{" "<" ...), the rebind check allows them, `accelerator()` passes them through, and muda `parse_code` (accelerator/mod.rs ~258) rejects them, so `builder.build(&app)?` (menu.rs:157/165) makes `set_app_menu` return Err before `set_menu`. With such an override stored, the first call at launch fails and Tauri's default menu stays, whose Quit is `PredefinedMenuItem::quit` (tauri menu/menu.rs:194): Cmd+Q skips the flush for the whole session; `createMenuSender` also re-sends every refresh. Fix: in menuModel.ts give an accelerator only for keys muda names (letters, digits, `` ` \ [ ] , = - . ' ; / ``, Space, Enter, Tab, Escape, Backspace, Delete, Home, End, PageUp, PageDown, Arrow*, F1-F24), else label only, with a vitest case (Shift+Cmd+"?" -> no accelerator); and in menu.rs, if a built item with an accelerator fails, build it again without the accelerator instead of failing the menu.
2. menuModel.ts:116 still types the label "Settings..." as a fallback. Omit the item when the action is absent (adjust the test that calls buildMenuModel([])).

## Repair, 2026-12-02 (agent-eb30, Sonnet)
1. menuModel.ts `nativeKey()`: a menu key only for letters, digits, ` \ [ ] , = - . ' ; /, Space, Enter, Tab, Escape, Backspace, Delete, Home, End, PageUp, PageDown, arrows, F1-F24; anything else (shifted punctuation "?", "+", ":") is label only. menu.rs `build_with_key_fallback`: an item whose key fails to build is built again without the key, so the menu is always set. Covered by the pure cargo test `an_unreadable_key_is_dropped_instead_of_failing_the_menu` (closure that fails when a key is given). Not covered: muda really rejecting a key (needs the native menu).
2. The "Settings..." fallback is gone: the Settings item (and its separator) is left out when the action is missing; test adjusted to include an openSettings action.
3. Owner decision "Insert page break shows its key": it was suppressed by the no-Cmd/Ctrl rule in menuModel.ts. Now a fixedChord action keeps its key, so the menu shows Shift+Enter. Caution for review: with a native Shift+Enter accelerator the menu may also run the item from other fields (enabled only while an editor exists; run focuses the editor). Hand-test below, step 5.
4. Rust sample gained hideOthers, showAll, zoom, closeWindow (15 items, asserted).
Fail first: `npx vitest run src/actions/menuModel.test.ts` before the code change: 3 failed | 11 passed (shifted punctuation gave an accelerator; Settings fallback present; page break had none). Log node_modules/.cache/personal-word-beta/T439-repair-fail-first.log. Rust fail-first not shown (new function).
After: vitest src/actions 46 passed; tsc -b clean; cargo full 133 passed, 2 ignored (log T439-repair-cargo.log).

### Owner hand test (built app)
1. Type a word, press Cmd+Q at once, reopen: the word is there. Repeat with Personal Word > Quit Personal Word from the menu bar.
2. In Settings > Shortcuts give a command Shift+Cmd+/ (or Shift+Cmd+=): every menu stays complete, Quit still saves the word (step 1 again).
3. Open each menu: Window has Minimize, Zoom, Close Window, Enter Full Screen; Personal Word has Services, Hide, Hide Others, Show All.
4. Cmd+W after typing, reopen: the word is there.
5. Insert > Insert page break shows Shift+Return; type Shift+Return in the editor (one page break) and in a Settings text box (nothing inserted).
Item 3 (Settings on Projects page) still goes to T446 with the lines above.

## Opus re-review, 2026-12-02 (T439): REJECT
Correction to my first review: its change 1 rested on a wrong premise. Tauri never fails a build on an unreadable key: every builder parses with `accelerator.and_then(|s| s.as_ref().parse().ok())` (tauri 2.12.4 menu/normal.rs:65, check.rs:68), so a bad key is silently dropped and the menu is still set. The menuModel.ts key filter is still worth keeping (the menu shows exactly what works); `build_with_key_fallback` is dead code.
Required:
1. Insert page break must not get a native Shift+Enter accelerator (menuModel.ts `accelerator(chord, fixed)`). The editor already handles Shift+Enter (src/editor/pageBreakKeys.ts:47). A menu key equivalent for Shift+Return would either fire as well (two page breaks) or catch Shift+Return typed in other fields (footnote area, comments, Settings boxes, dialogs, palette) and run `insertPageBreak` on the main editor (insert.ts:9 focuses it first), which changes writing the person did not touch. Which of the two happens depends on how WebKit and AppKit pass the key, which nobody can prove without a native run, and both are bad. Fix: drop the `fixed` exception, so chords without Cmd/Ctrl get no accelerator again. Owner decision (24) is met by showing the key in the label instead: muda has no display-only shortcut, so for such an item build the label as `${menuLabel ?? label}  ${formatChord(chord)}` (e.g. "Insert page break  ⇧↩"), derived from the chord, not typed. Update the test at menuModel.test.ts:246 to expect no accelerator and the key in the label.
2. Remove `build_with_key_fallback` and its test (menu.rs:117-127, :308-321) and go back to plain `builder.build(&app)`: it cannot run for the reason it names, and its comment says something false.
Other fixed chords: redo (Shift+Cmd+Z) and edit.undo (Cmd+Z) are left out of the menu (the native Undo/Redo stand in); openSettings (Cmd+,) has Cmd and the page handler skips fixed chords (App.tsx:1003), so one press opens Settings once. Only the page break is affected.

## Repair 2, 2026-12-02 (agent-35e2, Opus worker)
The two changes the re-review required; nothing else moved.
1. menuModel.ts: `accelerator(chord)` lost its `fixed` exception, so a chord without Cmd or Ctrl gets no menu key again (Shift+Return is never a native key; the editor's own handler in pageBreakKeys.ts:47 stays the only one). Owner decision 24 is met in the LABEL: in `item()`, when a chord exists but gives no menu key (no Cmd/Ctrl, or a key the menu cannot read), the label becomes `${menuLabel ?? label}  ${formatChord(chord)}`, built from the declared (or rebound) chord, never typed. "Insert page break  ⇧↩". An item that gets a native key keeps its plain label, so a key is never shown twice. Among the current defaults only Insert page break is affected (grep of src/actions/defs: no other default chord lacks Cmd/Ctrl); a user rebind to a bare key or to shifted punctuation ("Q  ⇧⌘?") now shows the same way. Also corrected the false comment on `NAMED_KEYS` ("would make the whole menu fail" -> "would be dropped silently"), per the re-review's correction. Unchanged: the `nativeKey` filter, Settings left out when the action is missing, Quit/system items.
2. menu.rs: `build_with_key_fallback` and its test removed; both item kinds go back to `if let Some(key) = accelerator { builder = builder.accelerator(key) }` then plain `builder.build(&app)`. Rust sample still 15 items; Quit still an ordinary item whose click calls `app.exit(0)`. No fail-first for a deletion.
Tests (menuModel.test.ts): the page-break test now expects no accelerator and the label "Insert page break  ⇧↩"; the unreadable-key test also checks labels ("Q  ⇧⌘?", "P  ⇧⌘+", "C  ⇧⌘:", "X  ⌘Dead") and that readable ones (F12, /, 7) keep plain labels; new: menuLabel wins and an item with no chord keeps its plain label; new invariant over the real allActions(): an item with a native key never has the key in its label. That invariant passed before the fix too (it is a guard, not a fail-first).
Fail first: `npx vitest run src/actions` before the code change: Tests 3 failed | 45 passed (48) -- "expected 'Q' to be 'Q  ⇧⌘?'", page break "expected ... to not have property accelerator", "expected 'Short' to be 'Short  ⌥K'". Log node_modules/.cache/personal-word-beta/T439-repair2-fail-first.log.
After: see the done note (vitest, tsc, cargo); cargo log node_modules/.cache/personal-word-beta/T439-repair2-cargo.log.

### Owner hand test (built app) -- final list
1. Type a word, press Cmd+Q at once, reopen: the word is there. Repeat with Personal Word > Quit Personal Word from the menu bar.
2. In Settings > Shortcuts give a command Shift+Cmd+/ (or Shift+Cmd+=): every menu stays complete, Quit still saves the word (step 1 again).
3. Open each menu: Window has Minimize, Zoom, Close Window, Enter Full Screen; Personal Word has Services, Hide, Hide Others, Show All.
4. Cmd+W after typing, reopen: the word is there.
5. Insert > the item reads "Insert page break  ⇧↩" (key shown in the name, not as a menu key -- changed from "shows Shift+Return"); type Shift+Return in the editor (one page break) and in a Settings text box (nothing inserted).
Item 3 (Settings on Projects page) still goes to T446 with the lines above.
Results (Repair 2): `npx vitest run src/actions` Tests 48 passed (48); `npx tsc -b` clean; cargo check + `cargo test --locked --offline --jobs 1 -- --test-threads=1` via test-slot --slot1: "test result: ok. 132 passed; 0 failed; 2 ignored" (133 minus the removed fallback test); menu tests 4 passed.

## Opus review 3, 2026-12-02 (T439): APPROVE
Both re-review changes are in: no native key without Cmd/Ctrl; a shortcut that cannot be a menu key is shown in the label (derived via formatChord, never with a native key); build_with_key_fallback removed. The label is display only: the item id stays action.id, Rust emits the id, runAction runs by id. A rebind re-runs the bridge effect (shortcuts dep) and the label/key follow the override. vitest src/actions 48 passed, tsc clean, cargo 132 passed (T439-review3-cargo.log).
