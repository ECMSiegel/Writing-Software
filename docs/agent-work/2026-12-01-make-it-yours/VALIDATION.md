# Make it yours -- final validation (MY61, gate T414)

Run 2026-12-03 by coordinator agent-a4f6 on the tree after waves 0-3 (f34b75b) plus wave 4 (T412, T413, T495) and wave 4b (T496-T502). Logs: `node_modules/.cache/personal-word-beta/GATE4-*` (not in git). Status of everything here: CLAIMED (Chromium, unit and Rust only; nothing run in the Mac app; the owner has not tested it).

| Step (PLAN.md "Validation") | Result |
|---|---|
| 1. `npx tsc -b` | passed, no errors |
| 2. `npm test` | 183 files, 2630 tests passed, 0 failed |
| 2b. UNIT layoutPrimitives, designTokens, hoverEmphasis, motion | passed |
| 3. cargo (no filter) | 152 passed, 0 failed, 2 ignored |
| 4. build + full browser suite, three workers | 1157 passed, 147 skipped, 2 failed: `tests/my-menu-scroll.spec.ts:25` and `tests/my-tables.spec.ts:86`. Both failed alone too (2/3, 1/3). An Opus investigation showed both fail the same way on f34b75b (wave 3, before any wave 4 work): test races, not app defects (menu: the scroll event from `scrollIntoViewIfNeeded` lands a frame after the right-click and closes the menu as designed; tables: Playwright's click retry scrolls the page so a cell measured before the click is stale). Test-only fixes applied (wait two frames; measure after the click and wait for the resize cursor): 55/55 with `--repeat-each 5`. |
| 5a. sizes | `src/Writer.tsx` 1665 (base 2385): met. `src/App.tsx` 3766 (base 3492): NOT met. Owner answer (53): commit now; moving code out of App.tsx is a separate task after the hand test. |
| 5b. packages and crates vs 90a0955 | `package.json` unchanged. `src-tauri/Cargo.toml`: feature flags only (`dock-quit-save = []`; objc2-app-kit NSApplication, NSMenu, NSMenuItem; objc2-foundation NSFileManager). No new crate. |
| 5c. layout budget vs 90a0955 | One number raised: `src/components/drag-reorder.css` 1 -> 2 (owner answer 44). `src/history/history.css` enters at 2 (owner answer 40). Every other new CSS file enters at 0. |
| 6. `remove_dir_all` in src-tauri/src | Only `src-tauri/src/backup.rs:149` (removes a half-written backup folder this call just created) and `:167` (prunes this feature's own older backups beyond the kept count), as the plan's Risks allow. No project folder is ever erased. |
| 7. Opus eyes-on screenshots | The README gallery (T495: 134 light and dark shots of Settings tabs, looks, Projects page, Trash, search and peek, toolbar, selection bar, find bar, three panes, history slider) was looked at shot by shot by an Opus reviewer, who re-shot groups 02-06; G14 (three panes) re-shot at 1800 px for T496. Wave 4b visible work (T498/T501 slider, T496 notice) reviewed in light and dark by Opus. |
| 8. `npm run tauri build` | see HANDOFF.md (bundle path and sha256) |
| 9. Native checks | Not run: on the hand-test sheet `HANDTEST.md` for the owner. |

Not covered: macOS WebKit for every change; the Dock-quit feature (needs `--features dock-quit-save`, not in this build).
