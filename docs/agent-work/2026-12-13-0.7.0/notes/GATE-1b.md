# GATE-1b (T1041) -- three specs that later Wave 1 decisions replaced (tests only, CLAIMED, Chromium)

The Wave 1 gate's full run had five failures. `drop-target:123` and `my-focus:370` passed 3 of 3 alone. These three failed 3 of 3 alone (`v7/GATE-1-logs/rerun.log`):

- `writing-aids:291`: asserted the older rule "the shared bar stays in split focus mode, so the panes never move" (tops 225 -> 185). Owner decision 14 and default W13 (WS-11) say the bar collapses and the panes move up one bar height on entering. Now: both panes rise by exactly the bar's measured height, the headers are clear while the bar is hidden, revealing it moves neither pane, leaving focus mode puts them back. The old "headers never covered with the bar revealed" check is gone on purpose: W13 draws the revealed bar over them (an owner item in HANDOFF.md).
- `ws-work-column:160`: the test clicked the mark while it still read "Unsaved edits" (x 1758.59, 93.1 wide); it then narrowed to "Saved" (x 1793.17, 58.5 wide) while the popover kept the place it opened at, hence 34.58 px. Measured in the spec before and after a wait. Now it waits for "Saved" before clicking; the 2 px assertion is unchanged. For the owner: the popover does not follow the mark if a save finishes while it is open.
- `st-form-edge:73`: the 100 px limit was measured with "This project". ST-15 added "All projects" to search results; it is narrower and all marks end at one right edge, so its left edge is 100.47 px from the dropdown. "All projects" rows get 104 px; "This project" rows keep 100.

After: the three whole specs, fresh build: 39 passed (`v7/GATE-1-logs/gate1b.log`). Two debug `console.log` lines were removed afterwards.
