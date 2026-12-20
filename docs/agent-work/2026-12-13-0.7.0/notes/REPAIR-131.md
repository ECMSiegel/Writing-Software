# 131 and 42 -- Undo in the active editor

CLAIMED, 2026-12-19. The old native menu installed WebKit history roles. The Edit menu now sends edit.undo and redo to the same action registry as the toolbar. A focused input keeps its own editing command. The scrolling section keeper also lends its editor to a split while scrolling is paused. Closing the split can resume that editor with its typing history.

The new WebKit split case failed after closing the right pane before the change. The ordinary split control passed. Both pass now. The menu model test checks the action IDs and Mac accelerators. See tests/sc-entry.spec.ts and tests/split-view.spec.ts.

In HT Many, type a marker in Chapter 6, one in Section 16 and another in Chapter 6. Use Mac Edit > Undo twice without moving focus. The rebuilt eb5a5168 app removed qaElm then qaOak and kept qaBirch in Section 16. Edit > Redo restored only qaOak. Toolbar Undo and then synthetic Cmd+Z in Section 16 returned both sections to their starting text. In Section 5, open Section 17 beside it, type qaSplit on the left and close the right pane. Undo was enabled both times and removed qaSplit after closing. No acceptance claim for physical keys.
