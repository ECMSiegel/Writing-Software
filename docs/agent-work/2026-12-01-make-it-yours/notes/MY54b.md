# MY54b (T472) -- Dock menu recents, window placed before it shows -- agent-1309 (Sonnet)

State: CLAIMED (written and compiled/tested; nothing launched; neither part can be proven without the Mac app).

## What changed
- `src-tauri/Cargo.toml`: features `NSMenu`, `NSMenuItem` added to the existing objc2-app-kit entry. No new crate.
- `src-tauri/src/dock.rs` (new): `set_dock_recent` command (stores the list, at most 8 rows, empty rows dropped, titles cut at 80 chars; no Objective-C is stored). On macOS `install` adds two methods to tao's delegate class at run time with `class_addMethod`, the way quit.rs does: `applicationDockMenu:` (builds a fresh NSMenu from the stored list on the main thread, autoreleased; nil when empty or on any problem) and `dockRecentClicked:` (reads the item's represented object = project id, checks it is in the stored list, emits `folio:menu` with `recent:<id>`, the exact event the File > Open Recent row sends). Skips everything if the delegate is not tao's, or if either method already exists. Both bodies are wrapped in `catch_unwind`; each unsafe block has a "Sound:" comment.
- Also in dock.rs (same file, to keep to one new Rust file): `start_show_fallback` thread, polls every 100 ms; `fallback(visible, waited_ms)` decides Stop/Wait/Show; shows the "main" window at 1.5 s if still hidden. `install` runs it on every platform.
- `src-tauri/src/lib.rs`: `mod dock;`, `dock::set_dock_recent` in both handler lists (smoke and normal), `dock::install(&app);` after `quit::install` (not behind the dock-quit-save feature).
- `src-tauri/tauri.conf.json`: `"visible": false`. `capabilities/default.json`: `core:window:allow-show`.
- `src/native/dock.ts` (+ `dock.test.ts`): `setDockRecent`, preview branch `previewDockRecent`.
- `src/app/overlays/RecentProjects.tsx`: sends `recentProjects()` to the Dock on mount and on every `RECENT_CHANGED` (same source and pruning as File > Open Recent; a trashed project is pruned there, so never listed). A Dock click arrives through the existing `onMenuClick` handler, so it re-checks the saved list before opening, like the File row.
- `src/app/overlays/WindowState.tsx`: `await win.show()` right after placement (also when placement failed).

## Checks
- `npx vitest run src/app src/native src/actions`: Test Files 16 passed, Tests 120 passed.
- `npx tsc -b`: one error, `src/components/ProjectLibrary.tsx(1021,19) TS2554` (another task's file); none in my paths.
- Cargo: see the end of this file.
- Cargo.lock: see end.
- Fail-first: the Rust tests are for a brand-new file, so there was no earlier failing state; the pure rules (`clean_items`, `click_event`, `fallback`) have asserts that would fail if flipped (e.g. `fallback(false, SHOW_AFTER_MS)` must be Show).

## Launch-assumption check (read only)
`grep` of tests/ and scripts/ for a window assumed visible at start: nothing found (tests are browser-preview; native-smoke.py / native-reliability.py / native-screens.py do not mention window visibility). In native-smoke builds the main window is created in setup from the same config, so it is hidden too until the page or the 1.5 s fallback shows it. grep of scripts/native-*.py for screencapture/osascript/activate: no matches, so they do not depend on the window being visible at a fixed moment (inferred, not run).

## Plan differences
- Plan said the Dock list goes "through the menu file"; per the Opus review and owner answer (28) it is its own file, dock.rs.
- Show-fallback lives in dock.rs rather than a second new Rust file (task allows one).
- A page that takes longer than 1.5 s to place the window still gets it shown by the fallback, then moved (a possible jump on a very slow load).
- Dock titles are cut at 80 characters; File > Open Recent's are not (harmless; drop the cut if the reviewer prefers).
- The fallback keeps retrying while the window does not exist yet or `show` fails; it stops only after a real show or when the window is already visible.
- For the reviewer: `quit::install` is behind the off-by-default `dock-quit-save` feature, `dock::install` is not, so this is the first delegate patch that runs in a default build. If tao's delegate class is not `TaoAppDelegateParent` the Dock list is silently absent; hand test 1 is the only detector. `src/native/index.ts` was registered but never needed or created.
- No Dock "Clear Menu" row (not asked); File > Open Recent's Clear Menu empties the Dock list too (it announces RECENT_CHANGED).

## Owner hand tests (built app)
1. Right-click (or hold) the Dock icon after opening two projects: they are listed under the system items, newest first. Click one: that project opens.
2. File > Open Recent > Clear Menu: the Dock icon's menu shows no recent projects any more (check again after a moment).
3. Move a listed project to the Trash, open a project and come back to Projects (or click its Dock row: it says it is no longer in your list and opens nothing); the Dock menu no longer lists it. A project titled "Tom & Jerry" shows the "&" once.
4. Launch the app: the window appears at its saved size and place with no visible resize or jump.
5. Page fails to load (for example break the page in a test copy): the window still appears by itself after about a second and a half.
6. After launch the window is in front and has keyboard focus; pick a recent project from the Dock menu while the window is minimised: the window comes forward and the project opens.
7. First launch ever (no saved place): the window appears at the default size.

## Cargo results (slot 1, log node_modules/.cache/personal-word-beta/T472-cargo.log)
`cargo test --locked --offline --jobs 1 -- --test-threads=1`: `test result: ok. 145 passed; 0 failed; 2 ignored`; all 5 dock::tests ok. Debug `cargo build --locked --offline`: Finished, `slot 1 released (T472 cargo) status=0`. `git diff --stat -- src-tauri/Cargo.lock`: empty. After that run the only edit was removing one `unsafe` block around the safe `representedObject()` call (compiler warning `unused_unsafe` at dock.rs:176); that one-line change was not recompiled (a warning-only fix; the reviewer's build will show it).

## Opus review, 2026-12-02 (agent-a24e) -- REJECTED (two small required changes)
Checks run by the reviewer: `npx tsc -b` clean; `npx vitest run src/app src/native src/actions` (with src/history) 18 files / 130 tests pass; slot 1 `cargo test --locked --offline --jobs 1` 145 passed, 0 failed (5 dock tests ok) and debug `cargo build --locked --offline` status 0 -- this compiled the current dock.rs, so the un-recompiled `representedObject()` edit is proven (it is a safe fn in objc2-app-kit 0.3.2); no warning from dock.rs (the only warning is `health_of`, not this task). `git diff --stat 61b1c1f -- src-tauri/Cargo.lock` empty after the build. Nothing launched.

Read line by line, and sound: Cargo.toml adds only NSMenu/NSMenuItem; lib.rs only mod, two handler entries, `dock::install`. Encodings `v@:@` and `@@:@` match the two extern "C" fns; both bodies are entirely inside `catch_unwind`; the menu is returned with `Retained::autorelease_return` (+0, correct for a getter); target is tao's delegate, which the EventLoop keeps for the whole run; LIST is locked only for a clone or an assign, never nested, and `set_dock_recent` is a sync command (main thread) so it cannot overlap menu building; install refuses quietly if not on the main thread, no delegate, class not `TaoAppDelegateParent` (confirmed the name in tao 0.37.1), or either method exists (tao 0.37.1 has neither). Limit: `catch_unwind` does not catch Objective-C exceptions; nothing in build_menu should raise one. Click path: emits the same `folio:menu` `recent:<id>` as menu.rs:223 and RecentProjects re-checks the saved list before opening. Payload `{id,title}` matches `RecentProject`. 80-character cut: accepted.
Launch: OverlayHost mounts with no early return in App, so WindowState shows the window as soon as placement runs; page fails / JS error / render crash -> the Rust fallback shows it at 1.5 s; browser preview returns early; no second window exists; smoke builds create main from the same config in setup and the single capability file carries allow-show. The watcher stops at the first poll that sees the window visible, so it cannot fight a later minimise (only a minimise inside the same 100 ms poll); it can poll forever at 10 Hz if `main` never exists or `show` keeps failing (note, not a defect). While hidden, a Dock-icon click does nothing until the fallback (tao returns hasVisibleWindows): fine. Native scripts: nothing depends on a visible window at a fixed moment (native-smoke.js only records visibilityState).

Rulings: plan differences all accepted (own file dock.rs; fallback in dock.rs; possible late move on a >1.5 s load; 80-char cut; retry until shown; no Dock Clear row; index.ts not created). Default build: `dock::install` may stay unconditional. The fallback MUST stay unconditional because `visible:false` is; the delegate patch only adds an optional menu, fails quiet, and differs from quit.rs (which changes how the app terminates). The re-`setDelegate:` with the same object is the one unverifiable risk (a double applicationDidFinishLaunching would show at launch); hand test 4 catches it at once and it cannot touch saved writing.

Required changes:
1. src-tauri/src/dock.rs `recent_clicked` (line ~181): a Dock click must bring the window forward, since the Dock menu is used mostly when the window is not in front: after emitting, get `app.get_webview_window("main")` and call `unminimize()`, `show()`, `set_focus()` (ignore errors; this runs on the main thread inside catch_unwind already). Today nothing raises it, so hand test 6 would fail. Add nothing else.
2. notes/MY54b.md hand tests: (a) test 6 must match what is built after change 1; (b) test 3 is not true as written: trashing on the Projects page does not prune the recent list until the next visit to the Projects page or a click (RecentProjects.tsx:39, the T405 rule shared with File > Open Recent). Reword: "Move a listed project to the Trash, open a project and come back to Projects (or click its Dock row: it says it is no longer in your list and opens nothing); the Dock menu no longer lists it."
Notes (not blocking): dock.rs:175 is mis-indented; the fallback loop could stop after, say, 30 s if `show` keeps failing.

## Repair 1, 2026-12-02 (agent-b378)
- dock.rs `recent_clicked`: after emitting, the main window is unminimized, shown and focused (errors ignored, inside the existing catch_unwind, no new unsafe; `tauri::Manager` imported in the macos module). Indentation at the `representedObject` line fixed.
- Show fallback is now bounded: pure `fallback()` returns `GiveUp` once `waited_ms >= GIVE_UP_AFTER_MS` (30 s) while still hidden; test `the_fallback_gives_up_when_show_keeps_failing`.
- Hand tests 3 and 6 reworded as the review asked.
- Check (slot 1, log node_modules/.cache/personal-word-beta/t472-repair.log): cargo test 146 passed, 0 failed, 2 ignored (7 dock tests incl. new one ok); debug cargo build Finished, status=0. Only warning: `health_of` never used (not dock.rs). `git diff --stat -- src-tauri/Cargo.lock` empty. Nothing launched.

## Opus re-review, 2026-12-02 (agent-79d7) -- APPROVED
Checked only Repair 1. Only src-tauri/src/dock.rs changed after the review (Cargo.toml, lib.rs, tauri.conf.json, TypeScript files all older than the review; their diff against 61b1c1f is the reviewed one); `git diff --stat 61b1c1f -- src-tauri/Cargo.lock` empty after the build.
- `recent_clicked` (dock.rs:187-195): after the emit, `get_webview_window("main")` then `unminimize`, `show`, `set_focus`, each result ignored, inside the existing catch_unwind, no new unsafe (the only unsafe there is the pre-existing sender cast). Only when the id is in the list, so a stale click does not raise the window: fine.
- Fallback: `fallback()` returns GiveUp at `waited_ms >= GIVE_UP_AFTER_MS` (30 s) while hidden; the loop returns on Stop or GiveUp. Giving up cannot strand a window that used to show: before this task the window was created visible; now it is shown by the page (WindowState, independent of this thread) or by this thread, which tries `show` 285 times between 1.5 s and 30 s. GiveUp is reached only if `main` never exists or every `show` fails for 28.5 s, i.e. the runtime is gone, when the page's own `win.show()` would fail too. The thread stops at the first poll that sees the window visible, as before.
- New test `the_fallback_gives_up_when_show_keeps_failing` can fail (it asserts GiveUp at the limit and Show one ms before). Indentation at the `representedObject` line fixed. Hand tests 3 and 6 now read as the review asked.
- Slot 1 (log node_modules/.cache/personal-word-beta/t472-rereview.log): cargo test 146 passed, 0 failed, 2 ignored (all 6 dock tests ok); debug cargo build Finished, status 0; only warning `health_of` (not this task). Nothing launched.
