# Wave 2 gate, first part -- Writing Software 0.7.0
Run by the coordinator (the main session), 2026-12-16, 18:25 to about 19:50 EST. CLAIMED: Chromium and headless tests; nothing here is the built Mac app.

The owner stopped Wave 2 here ("Yes, stop there"): 26 cards approved, the other 14 scrolling cards (T1014 to T1027) and Wave 3 held. The scrolling view is hidden: no Settings row, search result, action or menu item, and the setup file carries no project settings; only a stored `true` in a project turns it on.

## The tree
HEAD `612f06e4` plus T999 to T1013, T1042 to T1052. `src/`, `tests/`, `src-tauri/src/`, `scripts/` and `public/` byte-identical before and after the run. No agent was running. Logs: `node_modules/.cache/personal-word-beta/v7/GATE-2-logs/`.

## Results
| Check | Result | This morning (GATE-2a) |
|---|---|---|
| TSC | exit 0 | exit 0 |
| UNIT | 4439 passed, 3 expected fail, 3 skipped | 4374 / 3 / 3 |
| GUARDS, BUDGET, RATCHET | 38 passed; both budget files unchanged | 38 |
| CARGO | 283 passed, 3 ignored | not run |
| E2E, whole suite, 3 workers | 2783 passed, 3 failed, 245 skipped; 52.4 min | 2683 / 2 / 244 |
| 122 pictures | 2 of 2 specs passed | not run |

Per spec file against GATE-2a: none missing, none with fewer tests or more skips; 7 new spec files.
Pictures against Wave 1's: 115 byte-identical; the other 7 differ by 2 to 12 pixels each, in the sidebar.

## The three failures
All three passed 5 of 5 alone.
- `fp-checkbox-rows:124` and `fp-export-popover:290`: older than Wave 2. At 6 workers they also fail on the app built from `612f06e4`: checkbox-rows 1 of 25 there, 2 of 25 here; export-popover 4 of 85 there, 3 of 85 here. checkbox-rows reads the order straight after the key press. In export-popover, Escape probably comes before the popover has taken the focus, one frame after it opens (inferred, not traced).
- `st-control-sizes:15`: the Selection colour swatch was missing once. It passed 85 of 85 times at 6 workers and 5 of 5 alone. Not repeatable; cause not traced.

## Not run
The Mac app; WebKit on the whole suite (only the cards' own runs); the opt-in trial specs as part of this gate.
