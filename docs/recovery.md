# Saving, recovery, and backups

Writing Software keeps projects on this Mac. SQLite is the saved copy; portable JSON and text files are secondary copies. Keep a separate backup for writing you cannot replace.

## What the save indicators mean

- **Saving…** means Writing Software has a write queued or in progress.
- **Unsaved edits** means the latest edit has not been acknowledged by SQLite.
- **Saved** means the latest queued revision completed its SQLite transaction. The JSON and text copies may still be catching up; an error banner names a portable-copy problem and offers Retry.
- **Save failed** means SQLite did not acknowledge the latest revision. The app keeps the edit in memory and keeps its recovery journal when possible. Retry the save before closing or switching away.

The editor schedules a save after typing stops and also sets a maximum scheduling wait while typing continues. That wait only bounds when a healthy queue attempts persistence. Slow or failed storage, app suspension, and a blocked event loop can make it longer. An edit that has not reached SQLite is in app memory and, when the recovery journal could be written, in WebView recovery storage too; it is not a committed database revision.

When closing the app, Writing Software flushes pending edits and portable copies. If either operation fails, the app should stay open and show Retry. Resolve the error before closing. If Retry keeps failing, see what failed:

- **The save itself** (the save mark at the top says **Save failed**). Keep the app open. A complete project file needs the save to work first, so it cannot be made yet. Copy anything not saved (text, fragments, research notes, comments) into another app. **Export** may still make a Word or PDF file of the manuscript; it stops if a picture in it cannot be read. Make a complete copy once saving works again. A copy of the project folder holds only what was saved.
- **Only a portable copy** (the save mark says **Saved**, and the error says the database was saved but a portable copy failed, and for which project). Your writing is in the database, so a complete copy can be made. The error can be about a project that is not on screen, and an export is always of the project on screen: open the project the error names first, then use **Export > Complete project (.pwproject)** and keep the file somewhere else. **Retry** tries the portable copies of every project again.

## Make and verify a backup

1. Use **Export > Complete project (.pwproject)** to save a complete copy: the project, every named version, the pictures, saved pages and PDFs they use, and two readable text copies. It does not carry the automatic recovery history. A **Markdown with images (.zip)** export also carries the pictures, but not the comments, snapshots, history or full source records, so it is not a full backup. Store the copy somewhere separate from the Mac's application-data folder.
2. To check that the copy can be read without replacing the current project, bring it in with **Recover from a project.json file…** (under **Start new project**). If the app says you already have this, the whole file was read and matches the project here. If the two differ it asks: choose **Keep both**, which adds the file as another project, and compare its sections, research material and pictures. Nothing here is replaced.
3. For a folder backup, press **Show path** beside Storage location in **Settings > Storage**, quit Writing Software, then copy the complete project folder (including `project.sqlite3`, `project.json`, `manuscript.txt`, `fragments.txt`, and the `attachments/` folder containing image binaries) to another disk or backup service. Do not copy only `project.sqlite3` while the app is open; SQLite may also have committed data in its WAL file.
4. The Mac app also makes dated backups by itself, in Documents > Writing Software Backups unless you choose another folder in **Settings > Storage**. They do not hold saved versions or the recovery history, and by default they are on the same Mac as your writing.
5. Keep more than one dated backup when the writing matters. A snapshot, portable mirror, or previous-session database backup on this Mac cannot protect against loss of the Mac or its drive.

## Recover after an interruption

When opening a project, Writing Software checks its saved database and any local recovery journal. If the journal contains a newer complete revision, the app can reopen that writing. If the journal is malformed, incomplete, or conflicts with the saved copy, the app keeps the raw journal and asks what to do. Export the journal first when you may want to read that copy yourself. Choose **Keep journal copy** to recover that version, or **Keep disk copy** or **Set aside and open** to continue from the saved project. Both copies are kept first: in the Mac app under `recovery-set-aside/<project id>/` in the app's `projects` data folder, where **Show in Finder** opens them (the app has no viewer for them). If 0.7.0 says a journal is damaged after 0.8.0 was used, press **Cancel** there and open the project in 0.8.0: **Discard and open** in 0.7.0 would remove those words.

Before restoring an older version, Writing Software creates a safety snapshot of the current project. Open **Snapshots & history** to inspect versions; a version opens as pages in the main window, and **Back to the manuscript** returns to your draft without changing anything. A restore is a new project revision; the safety snapshot is available there if you need to return to the pre-restore state.

If a project fails to open or SQLite reports damage, do not delete or replace its folder. Quit the app, copy the entire folder to a separate location, and preserve the JSON mirror, the `attachments/` directory, and any `previous-session.sqlite3` file before trying an import or restore. Importing a JSON mirror creates a separate project so the original remains available for comparison. A mirror carries no files: one that names a picture is refused, and PDFs and saved web pages do not come with it. To bring those back, use **Restore from a backup** (**Settings > Storage**) with a whole dated backup folder.

## Limits

The recovery journal is written synchronously to WebView local storage, but WebKit schedules its disk writes and Writing Software cannot fsync that store. The SQLite commit is the save acknowledgement. After a sudden termination an edit that was not committed may come back from the journal, or it may be lost: the journal could not be written, or had not yet reached the disk.

Isolated native tests killed the app at checkpoints between asset staging and the edit that uses the asset, between the SQLite commit and the portable copies (the copies were repaired on the next start), during a research-source merge, and during a snapshot restore, and checked that the project and a safety snapshot came back intact (task T018; run IDs in [validation.md](validation.md)). These runs used the diagnostic build, synthetic data and an owned process, so they are narrower than a real shutdown. SQLite WAL with macOS `fullfsync=ON` and `checkpoint_fullfsync=ON` asks macOS for its stronger flush on commits and checkpoints.

On this Intel Mac at low load, saving a 100,000-word document's one edited section measured 116.57 / 130.43 / 124.37 ms at the 95th percentile in three runs, inside the 150 ms target. That is a measurement on one machine; Apple silicon is unmeasured, and a heavily loaded Mac was slower in an earlier run (347 to 499 ms). While a save is in progress, typing is held in memory and, when it can be written, in the recovery journal. A save acknowledgement and the journal are not an external backup. Sudden physical power loss, a kernel panic or storage hardware failure cannot be guaranteed against; external backups remain necessary.
