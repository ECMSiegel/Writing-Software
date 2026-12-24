//! Read-only full-library search.
use rusqlite::{Connection, OpenFlags, TransactionBehavior};
use serde::Serialize;
use std::{fs, path::Path};
use tauri::Manager;
use uuid::Uuid;

#[derive(Serialize, Debug, Clone, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Hit {
    pub project_id: String,
    pub project_title: String,
    pub entry_id: String,
    pub entry_title: String,
    pub snippet: String,
    pub offset: u64,
}

/// Runs on Tauri's async runtime and does the scan on a blocking worker, so the window never waits on it.
#[tauri::command(async)]
pub async fn search_projects(
    query: String,
    limit: u32,
    app: tauri::AppHandle,
) -> Result<Vec<Hit>, String> {
    if query.trim().is_empty() || limit == 0 {
        return Ok(Vec::new());
    }
    off_thread(move || scan(&app.state::<crate::State>(), &query, limit as usize)).await?
}

/// Even a read-only database handle makes side files beside the database, so the end of the app
/// has to know of a running scan (`close_library`). Scans share the lock and never wait for each other.
fn scan(state: &crate::State, query: &str, limit: usize) -> Result<Vec<Hit>, String> {
    let _scanning = state.2.read().unwrap_or_else(|error| error.into_inner());
    search_at(&library_root(state)?, query, limit)
}

/// Copies the projects folder path. The store lock ends with this call, before any project is opened.
fn library_root(state: &crate::State) -> Result<std::path::PathBuf, String> {
    let root = state
        .0
        .lock()
        .map_err(|error| error.to_string())?
        .root
        .clone();
    Ok(root)
}

async fn off_thread<T: Send + 'static>(
    work: impl FnOnce() -> T + Send + 'static,
) -> Result<T, String> {
    tauri::async_runtime::spawn_blocking(work)
        .await
        .map_err(|error| error.to_string())
}

fn search_at(root: &Path, query: &str, limit: usize) -> Result<Vec<Hit>, String> {
    let needle = query.trim().to_lowercase();
    if needle.is_empty() || limit == 0 {
        return Ok(Vec::new());
    }

    let mut project_ids = fs::read_dir(root)
        .map_err(|error| error.to_string())?
        .filter_map(|item| {
            let item = item.ok()?;
            if !item.file_type().ok()?.is_dir() {
                return None;
            }
            let id = item.file_name().to_string_lossy().to_string();
            Uuid::parse_str(&id).ok().map(|_| id)
        })
        .collect::<Vec<_>>();
    project_ids.sort();

    let mut hits = Vec::new();
    for project_id in project_ids {
        let path = root.join(&project_id).join("project.sqlite3");
        let Ok(mut project_hits) = search_project(&path, &project_id, &needle) else {
            // A damaged project is isolated from the rest of the library and is never repaired.
            continue;
        };
        hits.append(&mut project_hits);
    }

    hits.sort_by(|a, b| {
        a.project_title
            .to_lowercase()
            .cmp(&b.project_title.to_lowercase())
            .then_with(|| {
                a.entry_title
                    .to_lowercase()
                    .cmp(&b.entry_title.to_lowercase())
            })
            .then_with(|| a.project_id.cmp(&b.project_id))
            .then_with(|| a.entry_id.cmp(&b.entry_id))
    });
    hits.truncate(limit);
    Ok(hits)
}

fn search_project(path: &Path, project_id: &str, needle: &str) -> Result<Vec<Hit>, String> {
    let mut db = Connection::open_with_flags(
        path,
        OpenFlags::SQLITE_OPEN_READ_ONLY | OpenFlags::SQLITE_OPEN_NO_MUTEX,
    )
    .map_err(|error| error.to_string())?;
    let transaction = db
        .transaction_with_behavior(TransactionBehavior::Deferred)
        .map_err(|error| error.to_string())?;

    let header_json: String = transaction
        .query_row(
            "SELECT data FROM project WHERE id=?1",
            [project_id],
            |row| row.get(0),
        )
        .map_err(|error| error.to_string())?;
    let header: crate::store::Header =
        serde_json::from_str(&header_json).map_err(|error| error.to_string())?;
    if header.id != project_id {
        return Err("Project identity does not match its folder.".into());
    }

    let mut hits = Vec::new();
    for entry_id in header.entry_ids {
        let (stored_id, kind, title, text): (String, String, String, String) = transaction
            .query_row(
                "SELECT json_extract(data, '$.id'), json_extract(data, '$.kind'), json_extract(data, '$.title'), json_extract(data, '$.text') FROM entries WHERE id=?1",
                [&entry_id],
                |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?)),
            )
            .map_err(|error| error.to_string())?;
        if stored_id != entry_id {
            return Err("Entry identity does not match its row.".into());
        }
        if !matches!(kind.as_str(), "section" | "fragment") {
            continue;
        }
        if let Some((byte_start, byte_end)) = find_phrase(&text, needle) {
            let offset = text[..byte_start].encode_utf16().count() as u64;
            hits.push(Hit {
                project_id: project_id.to_owned(),
                project_title: header.title.clone(),
                entry_id: stored_id,
                entry_title: title,
                snippet: snippet(&text, byte_start, byte_end),
                offset,
            });
        }
    }
    transaction.commit().map_err(|error| error.to_string())?;
    Ok(hits)
}

fn find_phrase(text: &str, needle: &str) -> Option<(usize, usize)> {
    if text.is_ascii() {
        let folded = text.to_ascii_lowercase();
        let start = folded.find(needle)?;
        return Some((start, start + needle.len()));
    }
    let folded = text.to_lowercase();
    let start = folded.find(needle)?;
    let end = start + needle.len();
    Some((
        folded_offset_to_original(text, start, false),
        folded_offset_to_original(text, end, true),
    ))
}

fn folded_offset_to_original(text: &str, target: usize, round_up: bool) -> usize {
    let mut folded_offset = 0;
    for (original_offset, character) in text.char_indices() {
        let folded_len = character.to_lowercase().map(char::len_utf8).sum::<usize>();
        let folded_end = folded_offset + folded_len;
        if target == folded_offset {
            return original_offset;
        }
        if target < folded_end {
            return if round_up {
                original_offset + character.len_utf8()
            } else {
                original_offset
            };
        }
        if target == folded_end {
            return original_offset + character.len_utf8();
        }
        folded_offset = folded_end;
    }
    text.len()
}

fn is_word(character: char) -> bool {
    character.is_alphanumeric() || character == '_'
}

/// Up to 80 characters each side of the match (byte offsets), moved in to a whole word when the cut
/// falls inside one (never past the match), trimmed, with an ellipsis where text was left out.
fn snippet(text: &str, start: usize, end: usize) -> String {
    let chars: Vec<(usize, char)> = text.char_indices().collect();
    let start_index = chars.iter().position(|(byte, _)| *byte >= start).unwrap_or(chars.len());
    let end_index = chars.iter().position(|(byte, _)| *byte >= end).unwrap_or(chars.len());
    let mut left = start_index.saturating_sub(80);
    let mut right = (end_index + 80).min(chars.len());
    if left > 0 && is_word(chars[left - 1].1) && is_word(chars[left].1) {
        while left < start_index && is_word(chars[left].1) {
            left += 1;
        }
        while left < start_index && !is_word(chars[left].1) {
            left += 1;
        }
    }
    if right < chars.len() && is_word(chars[right - 1].1) && is_word(chars[right].1) {
        while right > end_index && is_word(chars[right - 1].1) {
            right -= 1;
        }
        while right > end_index && !is_word(chars[right - 1].1) {
            right -= 1;
        }
    }
    let from = chars.get(left).map_or(text.len(), |(byte, _)| *byte);
    let to = chars.get(right).map_or(text.len(), |(byte, _)| *byte);
    format!(
        "{}{}{}",
        if left > 0 { "…" } else { "" },
        text[from..to].trim(),
        if right < chars.len() { "…" } else { "" }
    )
}

#[cfg(test)]
mod tests {
    use super::*;
    use rusqlite::params;
    use serde_json::json;
    use std::time::{Duration, Instant};

    struct EntryInput<'a> {
        kind: &'a str,
        title: &'a str,
        text: &'a str,
    }

    /// The real editor document for a text: one paragraph node per blank-line-separated block.
    fn prose_mirror(text: &str) -> serde_json::Value {
        let paragraphs = text
            .split("\n\n")
            .filter(|block| !block.is_empty())
            .map(|block| json!({"type": "paragraph", "content": [{"type": "text", "text": block}]}))
            .collect::<Vec<_>>();
        json!({"type": "doc", "content": paragraphs})
    }

    fn make_project(root: &Path, title: &str, entries: &[EntryInput<'_>]) -> String {
        let project_id = Uuid::new_v4().to_string();
        let entry_ids = entries
            .iter()
            .map(|_| Uuid::new_v4().to_string())
            .collect::<Vec<_>>();
        let order = entries
            .iter()
            .zip(&entry_ids)
            .filter(|(entry, _)| entry.kind == "section")
            .map(|(_, id)| id.clone())
            .collect::<Vec<_>>();
        let header = json!({
            "id": project_id,
            "title": title,
            "createdAt": "2026-12-01T00:00:00Z",
            "updatedAt": "2026-12-01T00:00:00Z",
            "revision": 1,
            "order": order,
            "entryIds": entry_ids,
        });
        let dir = root.join(&project_id);
        fs::create_dir_all(&dir).unwrap();
        let db = Connection::open(dir.join("project.sqlite3")).unwrap();
        db.execute_batch(
            "CREATE TABLE project (id TEXT PRIMARY KEY, revision INTEGER NOT NULL, saved_at INTEGER NOT NULL, data TEXT NOT NULL);
             CREATE TABLE entries (id TEXT PRIMARY KEY, kind TEXT NOT NULL, data TEXT NOT NULL, blob INTEGER);",
        )
        .unwrap();
        db.execute(
            "INSERT INTO project (id, revision, saved_at, data) VALUES (?1, 1, 0, ?2)",
            params![project_id, header.to_string()],
        )
        .unwrap();
        for (entry, id) in entries.iter().zip(entry_ids) {
            let data = json!({
                "id": id,
                "kind": entry.kind,
                "title": entry.title,
                "content": prose_mirror(entry.text),
                "text": entry.text,
                "updatedAt": "2026-12-01T00:00:00Z",
                "origin": null,
            });
            db.execute(
                "INSERT INTO entries (id, kind, data, blob) VALUES (?1, ?2, ?3, NULL)",
                params![id, entry.kind, data.to_string()],
            )
            .unwrap();
        }
        project_id
    }

    #[test]
    fn snippet_starts_and_ends_on_whole_words() {
        // Non-ASCII words of 9 characters plus a space: the 80-character cuts fall inside words.
        let word = "ünïcödéx ";
        let text = format!("{}Erie Canal {}", word.repeat(20), word.repeat(20));
        let start = text.find("Erie").unwrap();
        let got = snippet(&text, start, start + 4);
        assert!(got.starts_with("…ünïcödéx ünïcödéx "), "{got}");
        assert!(got.contains("ünïcödéx Erie Canal ünïcödéx"), "{got}");
        assert!(got.ends_with("ünïcödéx…"), "{got}");
        // The cut at 80 lands 8 characters into a word, so the first kept word is the next whole one.
        assert_eq!(got.chars().filter(|c| *c == '…').count(), 2);
        let sentence = "The signal announced that the Erie Canal would open";
        let at = sentence.find("Erie").unwrap();
        assert_eq!(snippet("a cat sat", 2, 5), "a cat sat");
        assert_eq!(snippet(sentence, at, at + 4), sentence);
        let long = format!("{}cat{}", "x".repeat(100), "y".repeat(100));
        assert_eq!(snippet(&long, 100, 103), "…cat…");
    }

    #[test]
    fn searches_sections_and_fragments_across_projects_and_skips_damage() {
        let temp = tempfile::tempdir().unwrap();
        let first_id = make_project(
            temp.path(),
            "Alpha",
            &[EntryInput {
                kind: "section",
                title: "Opening",
                text: &format!("{}Find the chosen phrase{}", "a".repeat(90), "b".repeat(90)),
            }],
        );
        let second_id = make_project(
            temp.path(),
            "Beta",
            &[EntryInput {
                kind: "fragment",
                title: "A clipped note",
                text: "🙂 THE CHOSEN PHRASE is here",
            }],
        );
        let damaged_id = Uuid::new_v4().to_string();
        let damaged_dir = temp.path().join(&damaged_id);
        fs::create_dir_all(&damaged_dir).unwrap();
        let damaged_path = damaged_dir.join("project.sqlite3");
        fs::write(&damaged_path, b"not a sqlite database").unwrap();
        let before = fs::read(&damaged_path).unwrap();

        let hits = search_at(temp.path(), "chosen phrase", 10).unwrap();

        assert_eq!(hits.len(), 2);
        assert_eq!(hits[0].project_id, first_id);
        assert_eq!(hits[0].entry_title, "Opening");
        assert_eq!(hits[0].offset, 99);
        assert_eq!(hits[0].snippet, "…the chosen phrase…");
        assert_eq!(hits[1].project_id, second_id);
        assert_eq!(hits[1].entry_title, "A clipped note");
        assert_eq!(hits[1].offset, 7);
        assert_eq!(
            fs::read(damaged_path).unwrap(),
            before,
            "damaged projects are not repaired"
        );
        assert_eq!(search_at(temp.path(), "chosen phrase", 1).unwrap().len(), 1);
        assert_eq!(
            search_at(temp.path(), "   ", 10).unwrap(),
            Vec::<Hit>::new()
        );
    }

    #[test]
    fn finds_a_phrase_in_each_of_fifty_large_projects() {
        let temp = tempfile::tempdir().unwrap();
        let text = format!("{}target phrase", "word ".repeat(100_000));
        for index in 0..50 {
            make_project(
                temp.path(),
                &format!("Project {index:02}"),
                &[EntryInput {
                    kind: "section",
                    title: "Body",
                    text: &text,
                }],
            );
        }
        let hits = search_at(temp.path(), "TARGET PHRASE", 100).unwrap();
        assert_eq!(hits.len(), 50);
    }

    /// Fixed generated library: 50 projects x 4 entries x 25,000 words (100,000 words a project),
    /// real ProseMirror documents, curly quotes so the non-ASCII path is timed, the phrase in the
    /// last entry of each project so every entry is scanned. Isolated temp storage.
    /// Limit (owner, 2026-12-02, Q050): 3 s in a release build. ONLY the release run is a real check:
    /// `cargo test --release --locked --offline --manifest-path src-tauri/Cargo.toml --jobs 1 search -- --ignored --test-threads=1`
    /// The 30 s debug limit only catches a hang; a debug pass says nothing about speed.
    #[test]
    #[ignore = "speed check: run in a release build"]
    fn searches_fifty_hundred_thousand_word_projects_within_the_time_limit() {
        let limit = if cfg!(debug_assertions) {
            Duration::from_secs(30)
        } else {
            Duration::from_secs(3)
        };
        let temp = tempfile::tempdir().unwrap();
        // Each repeat is two words ("It's" and "“word”"): 4,167 repeats x 3 fillers x 2 words
        // gives 25,002 words per entry, so four entries make about 100,000 words a project.
        let filler = "It\u{2019}s \u{201c}word\u{201d} ".repeat(4_167);
        let paragraph_text = format!("{filler}\n\n{filler}\n\n{filler}");
        let last = format!("{paragraph_text}\n\nthe target phrase");
        let project_words: usize = [&paragraph_text, &paragraph_text, &paragraph_text, &last]
            .iter()
            .map(|text| text.split_whitespace().count())
            .sum();
        debug_assert!(
            (99_000..=101_000).contains(&project_words),
            "generated project has {project_words} words, expected about 100,000"
        );
        for index in 0..50 {
            make_project(
                temp.path(),
                &format!("Project {index:02}"),
                &[
                    EntryInput {
                        kind: "section",
                        title: "One",
                        text: &paragraph_text,
                    },
                    EntryInput {
                        kind: "section",
                        title: "Two",
                        text: &paragraph_text,
                    },
                    EntryInput {
                        kind: "fragment",
                        title: "Three",
                        text: &paragraph_text,
                    },
                    EntryInput {
                        kind: "section",
                        title: "Four",
                        text: &last,
                    },
                ],
            );
        }
        let started = Instant::now();
        let hits = search_at(temp.path(), "TARGET PHRASE", 100).unwrap();
        let elapsed = started.elapsed();
        eprintln!(
            "50 projects x 100,000 words: {elapsed:?} (limit {limit:?}; {project_words} words a project)"
        );
        assert_eq!(hits.len(), 50);
        assert!(elapsed < limit, "search took {elapsed:?}, limit {limit:?}");
    }

    #[test]
    fn search_work_runs_off_the_calling_thread() {
        let caller = std::thread::current().id();
        let worker =
            tauri::async_runtime::block_on(off_thread(|| std::thread::current().id())).unwrap();
        assert_ne!(caller, worker);
    }

    #[test]
    fn store_lock_is_free_once_the_root_is_copied() {
        let temp = tempfile::tempdir().unwrap();
        let state = crate::State(
            std::sync::Mutex::new(crate::store::Store::new(temp.path().to_path_buf()).unwrap()),
            std::sync::Mutex::new(()),
            Default::default(),
        );
        let root = library_root(&state).unwrap();
        assert_eq!(root, temp.path());
        assert!(state.0.try_lock().is_ok(), "store lock must not be held");
    }

    #[cfg(unix)]
    #[test]
    fn the_library_is_released_only_when_no_search_is_running() {
        use std::{fs::File, os::fd::AsRawFd, sync::mpsc, time::Duration};
        let temp = tempfile::tempdir().unwrap();
        let id = make_project(
            temp.path(),
            "Alpha",
            &[EntryInput { kind: "section", title: "Opening", text: "the chosen phrase" }],
        );
        let state = std::sync::Arc::new(crate::State(
            std::sync::Mutex::new(crate::store::Store::new(temp.path().to_path_buf()).unwrap()),
            std::sync::Mutex::new(()),
            Default::default(),
        ));
        let search = || {
            let (done, found) = mpsc::channel();
            let state = state.clone();
            std::thread::spawn(move || done.send(scan(&state, "chosen phrase", 10)));
            found
        };
        let open = || File::create(temp.path().join(".personal-word-instance.lock")).unwrap();
        let takes = |file: &File| unsafe { libc::flock(file.as_raw_fd(), libc::LOCK_EX | libc::LOCK_NB) } == 0;
        let (first, second) = (crate::InstanceLock(open()), open());
        assert!(takes(&first.0));

        // SQLite lets a reader wait up to 5 seconds for a database that is in use: a scan that runs.
        let other = Connection::open(temp.path().join(&id).join("project.sqlite3")).unwrap();
        other.execute_batch("BEGIN EXCLUSIVE").unwrap();
        let running = search();
        while state.2.try_write().is_ok() {
            std::thread::yield_now();
        }
        // By now it is at the database, so its own lock is the only one in the way.
        std::thread::sleep(Duration::from_millis(200));
        assert!(state.0.try_lock().is_ok() && state.1.try_lock().is_ok());
        crate::close_library(&state, &first);
        assert!(!takes(&second), "released while a search had a project open");

        // A second search runs beside the first, and both find what there is.
        let beside = search();
        std::thread::sleep(Duration::from_millis(100));
        other.execute_batch("COMMIT").unwrap();
        for found in [running, beside] {
            assert_eq!(found.recv_timeout(Duration::from_secs(10)).unwrap().unwrap().len(), 1);
        }

        while state.2.try_write().is_err() {
            std::thread::yield_now();
        }
        crate::close_library(&state, &first);
        assert!(takes(&second), "the library stayed taken");
        assert!(
            search().recv_timeout(Duration::from_millis(500)).is_err(),
            "a search opened a project after the release"
        );
    }

    #[test]
    fn never_creates_or_migrates_a_project_database() {
        let temp = tempfile::tempdir().unwrap();
        // A project folder with no database: nothing may be created inside it.
        let empty_id = Uuid::new_v4().to_string();
        let empty_dir = temp.path().join(&empty_id);
        fs::create_dir_all(&empty_dir).unwrap();
        // An old-looking database (no entries table): no table, no user_version change.
        let old_id = Uuid::new_v4().to_string();
        let old_dir = temp.path().join(&old_id);
        fs::create_dir_all(&old_dir).unwrap();
        let old_path = old_dir.join("project.sqlite3");
        {
            // WAL like real projects (store.rs). Closing the connection cleanly removes its side files.
            let db = Connection::open(&old_path).unwrap();
            db.execute_batch(
                "PRAGMA journal_mode=WAL; CREATE TABLE project (id TEXT PRIMARY KEY, data TEXT); PRAGMA user_version = 7;",
            )
            .unwrap();
        }
        let before = fs::read(&old_path).unwrap();

        assert!(search_at(temp.path(), "anything", 10).unwrap().is_empty());

        assert_eq!(fs::read_dir(&empty_dir).unwrap().count(), 0);
        assert_eq!(fs::read(&old_path).unwrap(), before);
        // Only the -wal and -shm side files may appear beside the database; nothing else.
        for entry in fs::read_dir(&old_dir).unwrap() {
            let name = entry.unwrap().file_name().to_string_lossy().into_owned();
            assert!(
                matches!(
                    name.as_str(),
                    "project.sqlite3" | "project.sqlite3-wal" | "project.sqlite3-shm"
                ),
                "unexpected file left behind: {name}"
            );
        }
    }

    #[test]
    fn maps_case_expansions_back_to_original_utf8_bounds() {
        let text = "İstanbul";
        let (start, end) = find_phrase(text, "i\u{307}st").unwrap();
        assert_eq!(&text[start..end], "İst");
    }
}
