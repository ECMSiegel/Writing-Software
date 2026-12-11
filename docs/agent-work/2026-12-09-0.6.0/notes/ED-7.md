# ED-7 -- Library search on several threads (T613): NOT NEEDED, nothing changed
Written by the Wave 0 coordinator, 2026-12-10. Card step 0: "Read `notes/ED-1.md`. If it says ED-7: NOT NEEDED, write that in this card's notes, change nothing and stop; the coordinator closes the card."

`notes/ED-1.md` (last section, the coordinator's re-timing on a quiet Mac): five release runs in a row took 500, 495, 487, 488 and 486 ms for 50 projects of 100,011 words, load average about 1.5. The slowest is under 1.0 s, so by ED-1's rule the verdict is **ED-7: NOT NEEDED**.

- No file was changed for this card. `src-tauri/src/search.rs` has only ED-1's change (the test prints the word count).
- The earlier verdict "RUN" came from runs on a busy Mac (0.5 to 3.1 s) and is replaced.
- Known and left open: on a busy Mac the same search took 1.0 s or more in 11 of 30 runs. If the owner wants the search fast on a busy Mac too, this card can be re-opened as written; nothing about it has gone stale except line numbers.

Mac-only check: with the app open and about 50 large projects, search the library for a phrase and see that results come in about a second. Document lines: none.
