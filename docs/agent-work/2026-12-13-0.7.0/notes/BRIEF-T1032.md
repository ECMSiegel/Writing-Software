# Brief for the outside agent: the computer-use hand check (board task T1032)
Written by the coordinator (agent-da2c), 2026-12-17. The owner starts this agent and says when it may take the screen. NOT READY until the line "App to test" below is filled in and T1032 is open on the board.

App to test: `src-tauri/target/aarch64-apple-darwin/release/bundle/macos/Writing Software.app` (in the project folder), version 0.7.0, built 2026-12-17 16:51 EST. SHA-256 of `Contents/MacOS/folio`: `769e022e3bc0732ed92861445488be21ccf54fbb850fd22d4f3762d484fd4687`. If `shasum -a 256` gives anything else, stop and tell the owner.

## What you do
Test the real Writing Software app on this Mac by hand, through computer use, in a throwaway home. You test and write down; you repair nothing. Read in this order, all in `docs/agent-work/2026-12-13-0.7.0/`: this file, `NATIVE.md` (the procedure), `HANDTEST.md` ("Start here" first, then the lines NATIVE.md's running order names).

## Rules that come before everything
HT below is `docs/agent-work/2026-12-13-0.7.0/tools/ht-session.sh`, run from the project folder.
1. **Start the app only with `HT start`**, every time, also after a crash. Anything else starts it on the owner's REAL writing: Finder, the Dock, Spotlight, Launchpad, `open`, your tool's "open application" command, a `personalword://` link (do not open or paste one anywhere), and the "Reopen" buttons of macOS after a crash or a restart.
2. Each sitting begins like this: ask the owner to quit their own Writing Software; `HT backup`; `HT start`; look at the Projects page (the first time it must be EMPTY, later it holds only the projects you made); `HT check`. If any of them says STOP, or you see a project you did not make, or your tool lists two Writing Software windows: quit the app, change nothing, tell the owner.
3. Each sitting ends like this: quit the app, `HT check`, and write its answer into NATIVE.md, "Results". If it says STOP, tell the owner; restore nothing.
4. `HT backup` is the only copying of the owner's data. Never run `cp`, `ditto`, `rsync`, `mv` or `rm` on anything in the owner's Library, and do not read the text of their projects.
5. **Every Save or Open panel** may show the owner's own folders. Press Cmd+Shift+G, type the full path of `node_modules/.cache/personal-word-beta/v7/FIN-5/home/Documents/ht` (with the project folder in front), Return, and check the panel shows that folder before you go on. Never press Replace: choose another name.
6. "Show in Finder" opens the owner's Finder: look, then close that window. Never empty the Trash and never use Put Back: it is the owner's real Trash.
7. Touch no other app beyond what a line asks (Word, Preview). Change no Mac system setting; a line that needs one (dark mode, Reduce Motion) is the owner's: ask, or write "unknown". Never type a password, never approve a security prompt.

## How to judge
- Write pass, fail or unknown, what you saw, the window size and the picture's name. "Unknown" is a good answer; a pass you did not see is not. Wheel and trackpad feel, momentum and Japanese or Chinese input are the owner's own hands: leave them unknown, also in the "Start here" group (120, 121, 123, 133).
- A synthetic key press is not always what a keyboard sends. If a shortcut does nothing, try the menu, and write down that the key was synthetic before calling it a fault.
- A fail: do it a second time, write the exact steps, then go on. Stop the session only for lost or misplaced words, a second crash, or a STOP from `HT`.
- Plan for two or three sittings: there are more than 100 lines. The same throwaway home carries on from one to the next.
- If you cannot set a window to the size a line names, use the nearest and write down the size you got.
- A line that needs a damaged file nobody prepared: "unknown: needs a prepared copy".
- Do the "Start here" group first; if time runs out, that group done well is worth more than all lines done quickly.

## The board
From the project folder: `python3 team/team.py join --label "<your tool>"` prints your ID; then `claim T1032 --agent <ID>`, `start T1032 --agent <ID>`. If the claim is refused, stop and tell the owner. Files you may edit: `HANDTEST.md` (Mac halves and results), `NATIVE.md` ("Results"), `notes/FIN-5.md` (yours), and the damaged copies NATIVE.md's "Prepared files" names, inside the throwaway home only. Pictures go to `node_modules/.cache/personal-word-beta/v7/FIN-5/shots/`. No code, no tests, no git commands that change anything, no installs. Finish with `done T1032 --agent <ID> --note "..."`; call results CLAIMED. The owner's acceptance is the owner's alone: do not write it for them.

## Last message to the owner
Plain English, at most 15 lines: is the real library unchanged (`HT check`); passes, fails and unknowns in numbers; each fail in one line with its steps; what is left for the owner's own hands.
