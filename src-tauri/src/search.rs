//! Read-only full-library search.
use rusqlite::{Connection, OpenFlags, TransactionBehavior};
use serde::{Deserialize, Serialize};
use std::{
    collections::HashMap,
    fs,
    os::unix::fs::MetadataExt,
    path::Path,
    sync::{
        atomic::{AtomicU64, AtomicUsize, Ordering},
        Arc, Mutex, MutexGuard,
    },
    time::{Duration, Instant, SystemTime},
};
use tauri::Manager;
use uuid::Uuid;

/// The answer to a search that a newer one ended. The page knows these words (src/native/search.ts).
const REPLACED: &str = "A newer search took its place.";
/// The words of about a thousand projects. Projects beyond it are read from disk by every search.
const ROOM: usize = 128 << 20;
/// A save gives its files their new date a moment before its words can be read, so a project
/// written this recently is read again by the next search.
const SETTLED: Duration = Duration::from_secs(5);
/// How long the words stay in memory after the last search.
pub const REST: Duration = Duration::from_secs(60);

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

/// What the searches share: a newer one ends the older one and goes on with the words it has read.
pub struct Searches {
    newest: AtomicU64,
    kept: Mutex<Kept>,
    room: usize,
    #[cfg(test)]
    opened: AtomicUsize,
}
#[derive(Default)]
struct Kept {
    projects: HashMap<String, (Stamp, Arc<Texts>)>,
    size: usize,
    used: Option<Instant>,
}
/// Of project.sqlite3 and of its -wal: when it was written, which file it is, its size, and when it was changed in any way.
/// An empty -wal says nothing: reading makes one. The Projects list goes by the same facts.
type Stamp = [Option<(SystemTime, [i64; 4])>; 2];
/// The sections and fragments of one project, in its order.
struct Texts {
    title: String,
    entries: Vec<Entry>,
    size: usize,
}
#[derive(Deserialize)]
struct Entry {
    id: String,
    kind: String,
    title: String,
    text: String,
}

/// Runs on Tauri's async runtime and does the scan on a blocking worker, so the window never waits on it.
#[tauri::command(async)]
pub async fn search_projects(
    query: String,
    limit: u32,
    app: tauri::AppHandle,
) -> Result<Vec<Hit>, String> {
    off_thread(move || scan(&app.state::<crate::State>(), &query, limit as usize)).await?
}

/// Even a read-only database handle makes side files beside the database, so the end of the app
/// has to know of a running scan (`close_library`). Scans share the lock and never wait for each other.
fn scan(state: &crate::State, query: &str, limit: usize) -> Result<Vec<Hit>, String> {
    let searches = state.2.read().unwrap_or_else(|error| error.into_inner());
    searches.search_at(&library_root(state)?, query, limit)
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

impl Default for Searches {
    fn default() -> Self {
        Searches {
            newest: AtomicU64::new(0),
            kept: Mutex::default(),
            room: ROOM,
            #[cfg(test)]
            opened: AtomicUsize::new(0),
        }
    }
}
impl Searches {
    fn kept(&self) -> MutexGuard<'_, Kept> {
        self.kept.lock().unwrap_or_else(|error| error.into_inner())
    }

    /// Gives the words back once no search has come for `idle`: the box is empty or closed.
    pub fn rest(&self, idle: Duration) {
        let mut kept = self.kept();
        if kept.used.is_some_and(|used| used.elapsed() >= idle) {
            *kept = Kept::default();
        }
    }

    fn search_at(&self, root: &Path, query: &str, limit: usize) -> Result<Vec<Hit>, String> {
        let needle = query.trim().to_lowercase();
        if needle.is_empty() || limit == 0 {
            return Ok(Vec::new());
        }
        let turn = self.newest.fetch_add(1, Ordering::SeqCst) + 1;
        let replaced = || self.newest.load(Ordering::SeqCst) != turn;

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
        {
            let mut kept = self.kept();
            kept.used = Some(Instant::now());
            kept.projects.retain(|id, _| project_ids.binary_search(id).is_ok());
            kept.size = kept.projects.values().map(|(_, texts)| texts.size).sum();
        }

        let next = AtomicUsize::new(0);
        let work = || {
            let mut hits = Vec::new();
            while !replaced() {
                let Some(id) = project_ids.get(next.fetch_add(1, Ordering::Relaxed)) else { break };
                // A damaged project is isolated from the rest of the library and is never repaired.
                let Ok(texts) = self.texts(root, id) else { continue };
                hits.append(&mut search_project(&texts, id, &needle));
            }
            hits
        };
        let threads = std::thread::available_parallelism().map_or(1, |n| n.get()).min(8);
        let mut hits = std::thread::scope(|scope| {
            let running: Vec<_> = (0..threads.min(project_ids.len())).map(|_| scope.spawn(&work)).collect();
            running.into_iter().flat_map(|thread| thread.join().unwrap()).collect::<Vec<_>>()
        });
        if replaced() {
            return Err(REPLACED.into());
        }

        hits.sort_by_cached_key(|hit| {
            (
                hit.project_title.to_lowercase(),
                hit.entry_title.to_lowercase(),
                hit.project_id.clone(),
                hit.entry_id.clone(),
            )
        });
        hits.truncate(limit);
        Ok(hits)
    }

    /// The words of a project: from memory while its files have not changed, or else from disk.
    fn texts(&self, root: &Path, project_id: &str) -> Result<Arc<Texts>, String> {
        let dir = root.join(project_id);
        let before = stamp(&dir);
        if let Some((_, texts)) = self.kept().projects.get(project_id).filter(|kept| kept.0 == before) {
            return Ok(texts.clone());
        }
        #[cfg(test)]
        self.opened.fetch_add(1, Ordering::SeqCst);
        let now = SystemTime::now();
        let texts = Arc::new(read_texts(&dir.join("project.sqlite3"), project_id)?);
        let settled = before.iter().flatten().all(|(date, _)| now.duration_since(*date).is_ok_and(|age| age >= SETTLED));
        if settled && stamp(&dir) == before {
            let mut kept = self.kept();
            let size = kept.size + texts.size - kept.projects.get(project_id).map_or(0, |old| old.1.size);
            if size <= self.room {
                kept.size = size;
                kept.used = Some(Instant::now());
                kept.projects.insert(project_id.to_owned(), (before, texts.clone()));
            }
        }
        Ok(texts)
    }
}

fn stamp(dir: &Path) -> Stamp {
    let look = |name: &str| {
        let file = fs::metadata(dir.join(name)).ok().filter(|file| file.len() > 0)?;
        Some((file.modified().ok()?, [file.ino() as i64, file.len() as i64, file.ctime(), file.ctime_nsec()]))
    };
    // The -wal first. A save moves from there into the database, so the other way round the old database and an
    // emptied -wal could be seen together, as if nothing had been saved.
    let side = look("project.sqlite3-wal");
    #[cfg(test)]
    tests::between_looks();
    [look("project.sqlite3"), side]
}

fn read_texts(path: &Path, project_id: &str) -> Result<Texts, String> {
    let mut db = Connection::open_with_flags(
        path,
        OpenFlags::SQLITE_OPEN_READ_ONLY | OpenFlags::SQLITE_OPEN_NO_MUTEX,
    )
    .map_err(|error| error.to_string())?;
    let transaction = db
        .transaction_with_behavior(TransactionBehavior::Deferred)
        .map_err(|error| error.to_string())?;

    let header = crate::store::read_header(&transaction, project_id)?;
    if header.id != project_id {
        return Err("Project identity does not match its folder.".into());
    }

    let mut entries = Vec::new();
    let mut stored = transaction
        .prepare("SELECT data FROM entries WHERE id=?1")
        .map_err(|error| error.to_string())?;
    for entry_id in header.entry_ids {
        // Steps over the document tree, most of the row. What this cannot read, SQLite decides about.
        let entry: Option<Entry> = stored
            .query_row([&entry_id], |row| {
                Ok(row.get_ref(0)?.as_str().ok().and_then(|data| serde_json::from_str(data).ok()))
            })
            .map_err(|error| error.to_string())?;
        let entry = match entry {
            Some(entry) => entry,
            None => transaction
                .query_row(
                    "SELECT json_extract(data, '$.id'), json_extract(data, '$.kind'), json_extract(data, '$.title'), json_extract(data, '$.text') FROM entries WHERE id=?1",
                    [&entry_id],
                    |row| Ok(Entry { id: row.get(0)?, kind: row.get(1)?, title: row.get(2)?, text: row.get(3)? }),
                )
                .map_err(|error| error.to_string())?,
        };
        if entry.id != entry_id {
            return Err("Entry identity does not match its row.".into());
        }
        if matches!(entry.kind.as_str(), "section" | "fragment") {
            entries.push(entry);
        }
    }
    drop(stored);
    transaction.commit().map_err(|error| error.to_string())?;
    let size = entries.iter().map(|entry| entry.text.len() + entry.title.len() + 200).sum();
    Ok(Texts { title: header.title, entries, size })
}

fn search_project(texts: &Texts, project_id: &str, needle: &str) -> Vec<Hit> {
    let found = texts.entries.iter().filter_map(|entry| {
        let (byte_start, byte_end) = find_phrase(&entry.text, needle)?;
        Some(Hit {
            project_id: project_id.to_owned(),
            project_title: texts.title.clone(),
            entry_id: entry.id.clone(),
            entry_title: entry.title.clone(),
            snippet: snippet(&entry.text, byte_start, byte_end),
            offset: entry.text[..byte_start].encode_utf16().count() as u64,
        })
    });
    found.collect()
}

fn find_phrase(text: &str, needle: &str) -> Option<(usize, usize)> {
    if text.is_ascii() {
        let folded = text.to_ascii_lowercase();
        let start = folded.find(needle)?;
        return Some((start, start + needle.len()));
    }
    // A capital sigma that ends a word lower-cases to ς: the same letter as σ, and as long.
    let folded = text.to_lowercase().replace('ς', "σ");
    let start = folded.find(&needle.replace('ς', "σ"))?;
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
    // Two characters more than it can reach on each side; the rest of a long section is not looked at.
    let from = text[..start].char_indices().rev().nth(81).map_or(0, |(byte, _)| byte);
    let to = text[end..].char_indices().nth(82).map_or(text.len(), |(byte, _)| end + byte);
    let (text, start, end) = (&text[from..to], start - from, end - from);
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

    /// The search as it was before the words were kept (0.8.0), word for word: every answer must equal its.
    mod before {
        use super::super::{find_phrase, is_word, Hit};
        use rusqlite::{Connection, OpenFlags, TransactionBehavior};
        use std::{fs, path::Path};
        use uuid::Uuid;

        pub fn search_at(root: &Path, query: &str, limit: usize) -> Result<Vec<Hit>, String> {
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

        /// Up to 80 characters each side of the match (byte offsets), moved in to a whole word when the cut
        /// falls inside one (never past the match), trimmed, with an ellipsis where text was left out.
        pub fn snippet(text: &str, start: usize, end: usize) -> String {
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
    }

    fn search_at(root: &Path, query: &str, limit: usize) -> Result<Vec<Hit>, String> {
        Searches::default().search_at(root, query, limit)
    }

    /// Dates what was just written an hour back.
    fn settle(root: &Path) {
        for item in fs::read_dir(root).unwrap() {
            for name in ["project.sqlite3", "project.sqlite3-wal"] {
                if let Ok(file) = fs::File::options().write(true).open(item.as_ref().unwrap().path().join(name)) {
                    if file.metadata().unwrap().modified().unwrap().elapsed().map_or(true, |age| age.as_secs() < 1800) {
                        file.set_modified(SystemTime::now() - Duration::from_secs(3600)).unwrap();
                    }
                }
            }
        }
    }

    thread_local!(static BETWEEN: std::cell::RefCell<Option<Box<dyn FnOnce()>>> = const { std::cell::RefCell::new(None) });
    /// Does what a test wants done between the looks at the two files.
    pub(super) fn between_looks() {
        if let Some(act) = BETWEEN.take() {
            act();
        }
    }

    fn opened(searches: &Searches) -> usize {
        searches.opened.swap(0, Ordering::SeqCst)
    }

    fn database(root: &Path, id: &str) -> Connection {
        Connection::open(root.join(id).join("project.sqlite3")).unwrap()
    }

    fn set_text(db: &Connection, text: &str) {
        db.execute("UPDATE entries SET data=json_set(data, '$.text', ?1)", [text]).unwrap();
    }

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
    fn a_capital_sigma_at_the_end_of_the_search_finds_it_inside_a_longer_word() {
        // It lower-cases to the word-ending small sigma there, and to the other one inside a word.
        let found = |text: &str, query: &str| find_phrase(text, &query.to_lowercase());
        assert_eq!(found("ΟΔΟΣΤΡΩΜΑ", "ΟΔΟΣ"), Some((0, 8)));
        assert_eq!(found("οδοστρωμα", "ΟΔΟΣ"), Some((0, 8)));
        assert_eq!(found("η ΟΔΟΣ τέλος", "οδοσ"), Some((3, 11)));
    }

    #[test]
    fn snippet_starts_and_ends_on_whole_words() {
        // Non-ASCII words of 8 characters plus a space: the 80-character cuts fall inside words.
        let word = "ünïcödéx ";
        let text = format!("{}Erie Canal {}", word.repeat(20), word.repeat(20));
        let start = text.find("Erie").unwrap();
        let got = snippet(&text, start, start + 4);
        assert!(got.starts_with("…ünïcödéx ünïcödéx "), "{got}");
        assert!(got.contains("ünïcödéx Erie Canal ünïcödéx"), "{got}");
        assert!(got.ends_with("ünïcödéx…"), "{got}");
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

        let hits = search_at(temp.path(), "Chosen Phrase", 10).unwrap();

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

        // A second search runs beside the first and takes its place.
        let beside = search();
        std::thread::sleep(Duration::from_millis(100));
        other.execute_batch("COMMIT").unwrap();
        assert_eq!(running.recv_timeout(Duration::from_secs(10)).unwrap().unwrap_err(), REPLACED);
        assert_eq!(beside.recv_timeout(Duration::from_secs(10)).unwrap().unwrap().len(), 1);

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
    fn answers_are_the_same_as_before_for_made_up_and_damaged_libraries() {
        const WORDS: [&str; 40] = [
            "the", "Settlement", "SETTLEMENT", "settlement", "was", "It\u{2019}s", "it's", "\u{201c}word\u{201d}", "\"word\"", "\u{2018}a\u{2019}",
            "é", "É", "e\u{301}", "naïve", "NAÏVE", "ÜNÏCÖDÉX", "İstanbul", "ısı", "ΟΔΟΣ", "οδός", "Σ", "STRASSE", "straße", "ẞ", "K",
            "ﬁne", "🙂", "👩‍👩‍👧", "漢字かな", "Привет", "ПРИВЕТ", "\u{0}", "a\\b", "tab\there", "\u{2028}", "\u{feff}", "x", "\u{1F1EB}\u{1F1F7}", "I", "--",
        ];
        const QUERIES: [&str; 30] = [
            "e", "E", "s", "settlement", "SETTLEMENT was", "  settlement  ", "it's", "it\u{2019}s", "\u{201c}word", "\"word\"", "é", "É", "e\u{301}", "\u{301}",
            "i\u{307}st", "istanbul", "οδος", "οδοσ", "σ", "ς", "ß", "k", "🙂", "👩", "字か", "привет", "zzz not there", "\u{0}", "\n\n", "   ",
        ];
        let mut seed = 0x9E37_79B9_7F4A_7C15_u64;
        let mut pick = move |below: usize| {
            seed ^= seed << 13;
            seed ^= seed >> 7;
            seed ^= seed << 17;
            (seed % below as u64) as usize
        };
        let (mut hits, mut damaged) = (0, 0);
        for library in 0..12 {
            let temp = tempfile::tempdir().unwrap();
            let root = temp.path();
            let mut texts = Vec::new();
            for number in 0..library * 2 {
                let mut words = |count: usize| {
                    let mut text = String::new();
                    for _ in 0..count {
                        text.push_str(WORDS[pick(WORDS.len())]);
                        text.push_str([" ", " ", " ", "", "\n\n"][pick(5)]);
                    }
                    text
                };
                let entries: Vec<_> = (0..number % 6)
                    .map(|entry| (["section", "fragment", "section", "note"][entry % 4], words(2), words([0, 1, 30, 400][(entry + number) % 4])))
                    .collect();
                let inputs: Vec<_> = entries.iter().map(|(kind, title, text)| EntryInput { kind, title, text }).collect();
                // Some titles are the same, or the same but for capitals.
                let title = if number % 3 == 0 { "Same Title".to_owned() } else { words(1) };
                let id = make_project(root, if number % 6 == 0 { "same title" } else { &title }, &inputs);
                texts.extend(entries.into_iter().map(|entry| entry.2));
                let db = database(root, &id);
                let broken = [
                    "UPDATE entries SET data=json_remove(data, '$.title') WHERE rowid=1",
                    "UPDATE entries SET data=json_set(data, '$.title', 12) WHERE rowid=1",
                    "UPDATE entries SET data=json_set(data, '$.title', json('{\"a\":[1,2]}')) WHERE rowid=1",
                    "UPDATE entries SET data=json_set(data, '$.text', NULL) WHERE rowid=2",
                    "UPDATE entries SET data=json_set(data, '$.id', 'other') WHERE rowid=1",
                    "UPDATE entries SET data=json_set(data, '$.kind', 'other') WHERE rowid=1",
                    "UPDATE entries SET data=substr(data, 1, length(data)/2) WHERE rowid=2",
                    "UPDATE entries SET data='{extra:1,}' || data WHERE rowid=1",
                    "UPDATE entries SET data=replace(data, '\"origin\":null', 'origin:+1 /* five */') WHERE rowid=1",
                    "UPDATE entries SET data=replace(data, '\"origin\":null', '\"text\":\"settlement twice\"') WHERE rowid=1",
                    "UPDATE entries SET data=CAST(data AS BLOB) WHERE rowid=1",
                    "DELETE FROM entries WHERE rowid=1",
                    "UPDATE project SET data=json_set(data, '$.entryIds[1]', json_extract(data, '$.entryIds[0]'))",
                    "UPDATE project SET data=json_set(data, '$.id', 'other')",
                    "UPDATE project SET data=json_remove(data, '$.createdAt')",
                    "DROP TABLE entries",
                ];
                if number % 2 == 1 {
                    db.execute_batch(broken[pick(broken.len())]).unwrap();
                    damaged += 1;
                }
            }
            if library > 8 {
                fs::create_dir(root.join(Uuid::new_v4().to_string())).unwrap();
                fs::create_dir(root.join("not a project")).unwrap();
                let id = make_project(root, "Not a database", &[]);
                fs::write(root.join(id).join("project.sqlite3"), b"not a sqlite database").unwrap();
            }
            settle(root);
            let mut queries: Vec<String> = QUERIES.iter().map(|query| query.to_string()).collect();
            for text in texts.iter().filter(|text| !text.is_empty()).take(12) {
                let from = pick(text.chars().count());
                queries.push(text.chars().skip(from).take(1 + pick(14)).collect());
            }
            let searches = Searches::default();
            for query in queries {
                let was = before::search_at(root, &query, usize::MAX).unwrap();
                for limit in [101, 1 + pick(8), usize::MAX] {
                    let now = searches.search_at(root, &query, limit).unwrap();
                    assert_eq!(now, was[..limit.min(was.len())], "{query:?}, limit {limit}");
                }
                hits += was.len();
            }
        }
        assert!(hits > 1_500 && damaged > 50, "{hits} results, {damaged} damaged projects compared");
    }

    #[test]
    fn a_snippet_of_a_long_text_is_the_same_as_before() {
        for word in ["a ", "word ", "ünïcödéx ", "x", "🙂", "\u{201c}It\u{2019}s\u{201d} "] {
            for (left, right) in [0, 1, 8, 9, 40, 78, 79, 80, 81, 82, 83, 84, 200].iter().flat_map(|l| [0, 1, 79, 80, 81, 82, 83, 200].map(|r| (*l, r))) {
                let some = |count: usize| word.chars().cycle().take(count).collect::<String>();
                let text = format!("{}CAT{}", some(left), some(right));
                let start = text.find("CAT").unwrap();
                assert_eq!(snippet(&text, start, start + 3), before::snippet(&text, start, start + 3), "{word:?} {left} {right}");
            }
        }
    }

    #[test]
    fn the_next_letter_opens_only_what_changed() {
        let temp = tempfile::tempdir().unwrap();
        let root = temp.path();
        let one = |title: &str, text: &str| make_project(root, title, &[EntryInput { kind: "section", title: "One", text }]);
        let ids: Vec<String> = (0..20).map(|n| one(&format!("Project {n:02}"), "a settlement")).collect();
        settle(root);
        let searches = Searches::default();
        let found = |query: &str| {
            let hits = searches.search_at(root, query, 101).unwrap();
            assert_eq!(hits, before::search_at(root, query, 101).unwrap());
            (hits.len(), opened(&searches))
        };
        assert_eq!(found("s"), (20, 20));
        assert_eq!(found("se"), (20, 0), "the second letter opens nothing");

        // A save that is still in the -wal, from another program: the database file itself has not changed.
        let outside = database(root, &ids[3]);
        outside.execute_batch("PRAGMA journal_mode=WAL; PRAGMA wal_autocheckpoint=0;").unwrap();
        settle(root);
        found("se");
        let date = stamp(&root.join(&ids[3]))[0];
        set_text(&outside, "a harbour");
        assert_eq!(stamp(&root.join(&ids[3]))[0], date);
        assert_eq!(found("se"), (19, 1));
        assert_eq!(found("harbour"), (1, 1), "written a moment ago, so read again");
        settle(root);
        assert_eq!(found("harbour"), (1, 1));
        assert_eq!(found("harbour"), (1, 0));

        // A new title, a deleted project and a new one.
        database(root, &ids[4]).execute("UPDATE project SET data=json_set(data, '$.title', 'Aaa')", []).unwrap();
        fs::rename(root.join(&ids[5]), root.join(format!("{}.deleted", ids[5]))).unwrap();
        one("Zzz", "one more settlement");
        assert_eq!(found("set"), (19, 2));
        assert_eq!(searches.search_at(root, "set", 1).unwrap()[0].project_title, "Aaa");
        assert_eq!(searches.kept().projects.len(), 19, "the deleted one is let go");
        opened(&searches);

        // Damaged now: it is out of the answer, and asked again each time.
        fs::write(root.join(&ids[6]).join("project.sqlite3"), b"not a sqlite database").unwrap();
        settle(root);
        assert_eq!(found("set"), (18, 3));
        assert_eq!(found("set"), (18, 1));
    }

    #[test]
    fn a_save_between_the_two_looks_and_a_file_replaced_from_outside_are_read_again() {
        let temp = tempfile::tempdir().unwrap();
        let root = temp.path();
        let id = make_project(root, "One", &[EntryInput { kind: "section", title: "One", text: "the harbour" }]);
        let path = root.join(&id).join("project.sqlite3");
        database(root, &id).execute_batch("PRAGMA journal_mode=WAL;").unwrap();
        settle(root);
        let searches = Searches::default();
        let words = || (searches.texts(root, &id).unwrap().entries[0].text.clone(), opened(&searches));
        assert_eq!(words(), ("the harbour".into(), 1));
        assert_eq!(words(), ("the harbour".into(), 0));

        // The save is in the -wal until the last one to hold the database lets go of it: here, between the two looks.
        let last = database(root, &id);
        last.execute_batch("PRAGMA wal_autocheckpoint=0;").unwrap();
        set_text(&last, "a lighthouse");
        BETWEEN.set(Some(Box::new(move || drop(last))));
        assert_eq!(words(), ("a lighthouse".into(), 1), "a save moved into the main file");

        // The same project written elsewhere, put in its place with the same size and date.
        settle(root);
        assert_eq!((words().1, words().1), (1, 0));
        let (before, other) = (fs::metadata(&path).unwrap(), root.join("other.sqlite3"));
        fs::copy(&path, &other).unwrap();
        set_text(&Connection::open(&other).unwrap(), "an old wharf");
        fs::File::options().write(true).open(&other).unwrap().set_modified(before.modified().unwrap()).unwrap();
        fs::rename(&other, &path).unwrap();
        let after = fs::metadata(&path).unwrap();
        assert_eq!((after.len(), after.modified().unwrap()), (before.len(), before.modified().unwrap()));
        assert_eq!(words(), ("an old wharf".into(), 1), "a file replaced from outside");
    }

    #[test]
    fn listing_and_saving_projects_between_two_letters() {
        let temp = tempfile::tempdir().unwrap();
        let mut store = crate::store::Store::new(temp.path().to_path_buf()).unwrap();
        let section = Uuid::new_v4().to_string();
        let mut project: crate::store::Project = serde_json::from_value(json!({
            "id": Uuid::new_v4().to_string(), "title": "Tides", "createdAt": "2026-12-01T00:00:00Z", "updatedAt": "2026-12-01T00:00:00Z",
            "revision": 1, "order": [section], "entries": [{"id": section, "kind": "section", "title": "One", "content": prose_mirror("the harbour"),
            "text": "the harbour", "updatedAt": "2026-12-01T00:00:00Z", "origin": null}],
        }))
        .unwrap();
        store.save(&project).unwrap();
        settle(temp.path());
        let searches = Searches::default();
        let found = |query: &str| (searches.search_at(temp.path(), query, 9).unwrap().len(), opened(&searches));
        assert_eq!(found("harbour"), (1, 1));
        store.list().unwrap();
        assert_eq!(found("harbour"), (1, 0), "the project list opens each project, but changes nothing");
        project.revision = 2;
        project.entries[0].text = "the lighthouse".into();
        store.save(&project).unwrap();
        assert_eq!(found("harbour"), (0, 1));
        assert_eq!(found("lighthouse"), (1, 1));
    }

    #[test]
    fn ten_letters_typed_quickly_do_the_work_of_one_or_two_searches() {
        let temp = tempfile::tempdir().unwrap();
        for n in 0..200 {
            make_project(temp.path(), &format!("Project {n:03}"), &[EntryInput { kind: "section", title: "One", text: "a settlement" }]);
        }
        settle(temp.path());
        let searches = Searches::default();
        let answers: Vec<_> = std::thread::scope(|scope| {
            let typed: Vec<_> = (1..=10)
                .map(|letters| {
                    std::thread::sleep(Duration::from_millis(2));
                    let searches = &searches;
                    let root = temp.path();
                    scope.spawn(move || searches.search_at(root, &"settlement"[..letters], 300))
                })
                .collect();
            typed.into_iter().map(|search| search.join().unwrap()).collect()
        });
        // Up to eight projects are in hand when a newer letter comes, and it may read those again.
        let read = opened(&searches);
        assert!((200..=400).contains(&read), "{read} projects opened for 200");
        for (letter, answer) in answers.iter().enumerate() {
            match answer {
                Ok(hits) => assert_eq!(hits.len(), 200),
                Err(why) => assert!(letter < 9 && why == REPLACED, "{letter}: {why}"),
            }
        }
        assert!(answers[9].is_ok());
    }

    #[test]
    fn words_are_kept_within_the_room_and_given_back_after_a_rest() {
        let temp = tempfile::tempdir().unwrap();
        for n in 0..10 {
            make_project(temp.path(), &format!("Project {n}"), &[EntryInput { kind: "section", title: "One", text: &"word ".repeat(200) }]);
        }
        settle(temp.path());
        let searches = Searches { room: 5_000, ..Default::default() };
        let found = |query: &str| (searches.search_at(temp.path(), query, 99).unwrap().len(), opened(&searches));
        assert_eq!(found("word"), (10, 10));
        assert_eq!(found("word"), (10, 6), "four projects fit, the others are read again");
        assert!(searches.kept().size <= 5_000);
        searches.rest(REST);
        assert_eq!(found("word"), (10, 6));
        searches.rest(Duration::ZERO);
        assert!(searches.kept().projects.is_empty());
        assert_eq!(found("word"), (10, 10));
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
