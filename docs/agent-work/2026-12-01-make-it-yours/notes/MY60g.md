# MY60g (T500): docs for the pane-width rule and MY60f

Worker: agent-5845 (Claude Code, Haiku 5.5), for coordinator agent-a4f6. Docs only: no code or tests touched.
Sources read: MY59c.md, MY60f-a.md (with both Opus reviews and Repair 1), MY60f-b.md (both reviews and Repair 1), MY60f-c.md, owner answers (48)-(52) in team/DECISIONS.md, and the code: `MIN_PANE_WIDTH = 420` in `src/split.ts:12`, notice in `src/App.tsx:818`, `refuseThirdPane` in `src/App.tsx` measuring the workspace (sidebar excluded).

## Lines changed (file:line, before -> after)

1. docs/user-guide.md:20 (Open beside): "but only in a window at least 1,100 px wide; in a narrower window a notice says so and the two panes stay" -> "but only if every pane would be at least 420 px wide", measured on the pane area with the sidebar excluded (about a 1,530 px window with the sidebar pinned); the notice text "A third pane needs at least 420 px for each pane." quoted; "A split saved with three panes still opens with three" added.
2. docs/user-guide.md:84 (menu bar zoom): "**Zoom in** and **Zoom out** ... have no key until you give them one in Settings > Shortcuts." -> "**Zoom in** (Cmd+=) and **Zoom out** (Cmd+-) ... If another action in Settings > Shortcuts already has one of those keys, your key wins and Zoom has no key until you give it one there (the same as Find)."
3. docs/user-guide.md:108 (Focus mode): "**Dimmed text opacity** (0.1 to 0.6, default 0.35, typed or stepped in a number box)" -> "(a slider from 0.1 to 0.6 in steps of 0.05, default 0.35, with the value shown beside it; the arrow keys step it and Home and End go to the ends)".
4. docs/user-guide.md:122 (Three panes): "adds a third on the right in a window at least 1,100 px wide ... At that width each text column is narrow" -> "adds a third on the right only if every pane would be at least 420 px wide ... each pane's text is about 220 px wide at the default margins".
5. docs/user-guide.md:127 (Undo): "margin and paper-size changes, bottom-row moves" -> "margin, paper-size and Page setup changes (Page numbers, Page header text as one step per burst of typing, Different first page, Page number position), bottom-row moves"; "and neither are the Page numbers rows in Page setup." -> "Shift+Cmd+Z does not redo ruler, margin, paper-size or Page setup changes, because the app has no project-level redo."
6. docs/limitations.md:24: heading "Three panes leave narrow text columns at a 1,100 px window (wave 4, T412; owner deciding)" -> "Three panes need 420 px each (wave 4, T412; decided 2026-12-03, owner decision 52)"; body: refused window 1,100 px and the "owner has not decided" options removed; now states the 420 px pane rule, the ~1,530 px window with sidebar pinned, ~220 px text at default margins, the saved-split rule. The dividers' 20/80 percent sentence and "Three panes are checked in Chromium only." kept.
7. docs/limitations.md:50 (palette): "Zoom in and Zoom out have no key by default." -> "Zoom in and Zoom out use Cmd+= and Cmd+-; if another action has taken one of those keys, Zoom has no key until you give it one."
8. docs/limitations.md:72: "Some Page setup rows are not undo steps (MY11)." -> "Shift+Cmd+Z does not redo project changes (MY11, updated MY60f-c)." Body now: Cmd-Z takes back ruler, margin, paper size and Page setup changes (listing the four rows, header-text burst rule with the 1 s pause); Shift+Cmd+Z does not redo them (no project-level redo); Page view and zoom still not undo steps.
9. docs/design-system.md:326 (Three panes): "A third pane is refused below a 1,100 px window; a stored three-pane split still opens with three. Narrow panes leave narrow text columns at that width: an owner decision is open (limitations)." -> "A third pane is refused unless every pane would be at least 420 px wide (`MIN_PANE_WIDTH` in `src/split.ts`, checked by `refuseThirdPane` in `src/App.tsx` on the pane area, sidebar excluded; owner decision 52). A stored three-pane split still opens with three. At 420 px a pane's text is about 220 px wide at the default margins (limitations)."
   Slider: design-system.md has no list of settings controls (checked: no control table), so no slider line was added there, per the brief's "if the file lists controls".
10. docs/architecture.md:113: "`THIRD_PANE_MIN_WIDTH` = 1,100 px)" -> "`MIN_PANE_WIDTH` = 420 px, `thirdPaneFits`). `refuseThirdPane` in `src/App.tsx` measures the pane area, sidebar excluded, before a third pane opens."
11. docs/changelog.md:13 (wave 4 line): "A third pane needs a window of at least 1,100 px. Its text columns are narrow at that width, an open question for the owner." -> "A third pane opens only if every pane would be at least 420 px wide (pane area, sidebar excluded; owner decision 52). Wave 4b (open, not committed): the zoom keys Cmd+= and Cmd+-, Focus mode's dimmed text opacity as a slider, and Page setup changes as undo steps."
12. README.md:17 (third pane line only): "A third pane needs a window at least 1,100 px wide, and at that width its text column is narrow." -> "A third pane opens only if every pane would be at least 420 px wide (about a 1,530 px window with the sidebar pinned)." Gallery images not touched.

## Hits left on purpose (grep of README.md and docs/ for the stale phrases)

- docs/design-system.md:173: row "| 1100 | 830 px | adds bullet list, numbered list, block quote |" is a toolbar-overflow width table (window width vs bar width), not the pane rule. Not re-measured, so left as is. Owner or a later pass can check it.
- docs/changelog.md:65, docs/limitations.md:60, docs/design-system.md:6, docs/validation.md:19: wave 6 evidence records saying window resizing at 1100/1600 px was not checked in Chromium. Historical record, not a pane rule; left as is.
- docs/user-guide.md:127 still contains "not undo steps" in "Switching Page view and zooming are not undo steps", which is still true.

## Plan differences / notes for the reviewer

- Brief said docs/limitations.md:72 "remove or narrow to what is still true": narrowed, as above.
- The stray scratch file `/t500_edit.py` may exist at the filesystem root from a `cat` step of mine (the shell variable TMPDIR was empty, so the write went there). A clean-up `rm` was blocked by a safety check and was not retried; the owner can delete `/t500_edit.py` by hand. It is outside the project and not a repo file.
- Docs describe code as checked: `MIN_PANE_WIDTH` 420 (src/split.ts:12), notice text (src/App.tsx:818), zoom default chords and yieldsKey (src/actions/defs/view.ts, per MY60f-a repair 1), dim slider 0.1-0.6 step 0.05 default 0.35 (src/settings/defs/focus.ts, per MY60f-b repair 1), Page setup undo (src/App.tsx onDocumentSettingsChange, per MY60f-c).
- Evidence level of the new wording stays CLAIMED: native WebKit hand checks are on the T414 sheet.

## Opus review, 2026-12-03 (agent-f37d, Claude Code Opus reviewer)

Verdict: APPROVED. Docs only; diffed every registered doc against node_modules/.cache/personal-word-beta/wave4b-base/. README changed only in the third-pane line (one hunk). No em or en dashes added; no VERIFIED claims.

Checked against code:
- Pane rule: `MIN_PANE_WIDTH = 420` (src/split.ts:12), `thirdPaneFits` (src/split.ts:152) tests every share of `withExtraPane` x container width; `refuseThirdPane` (src/App.tsx:811) measures workspace left to the Research aside's right (sidebar excluded), notice text matches src/App.tsx:818 exactly; open-time only, so a saved three-pane split still opens with three. 1,530 px = 3 x 420 + 270 px default sidebar (src/components/floating.ts:173).
- Zoom: Cmd+= / Cmd+- with `yieldsKey` (src/actions/defs/view.ts:16-21); `chordFor` (src/shortcuts/store.ts:137) drops the default when another action's saved override holds it, same as Find. Docs match.
- Dim slider: range 0.1-0.6 step 0.05 default 0.35 (src/settings/defs/focus.ts:19-30); `RangeField` (src/settings/SettingRow.tsx:53) is a native range with the value beside it (arrows, Home, End). Docs match.
- Page setup undo: onDocumentSettingsChange (src/App.tsx:2321) pushes one undo step per row; header text keeps one label and folds within FOLD_MS 1000 (src/undo/stack.ts). Redo exists only for editor text (src/actions/defs/edit.ts), so "no project-level redo" is true. Docs make no claim about Cmd+Z while focus is on a Page setup checkbox (T502), as required.
- Hits left alone are right: design-system.md:173 is the toolbar overflow table (window width vs bar width); changelog.md:65, design-system.md:6, limitations.md:60, validation.md:19 are wave 6 history; "not undo steps" at user-guide.md:127 is still true (Page view, zoom).

Notes (no change required):
1. "about 1,530 px" holds for an even two-pane split; an uneven split needs a wider window (the narrowest pane decides). "about" covers it.
2. "about 220 px of text" is an estimate carried from the decision 52 annotation, not a measurement; consistent with the old 75-100 px at 277 px panes.
3. /t500_edit.py does not exist at the filesystem root (checked with ls); no owner clean-up needed.
4. Follow-up outside T500's paths/scope: docs/design-system.md:336 (Ruler, wave 7) still says a ruler drag "is not on the text undo stack (Cmd-Z does not undo it), like the margin dropdown", stale since MY11; a later docs pass should narrow it to "not on the text undo stack; Cmd+Z undoes it as a project change".
