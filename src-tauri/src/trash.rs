//! Set-aside projects: list, restore, hand to the Mac's Trash, and the age sweep.
use chrono::{DateTime, Duration, SecondsFormat, Utc};
use rusqlite::{Connection, OpenFlags, OptionalExtension};
use serde::Serialize;
use serde_json::Value;
use std::{
    fs,
    path::{Path, PathBuf},
};
use uuid::Uuid;

type Result<T> = std::result::Result<T, String>;

#[derive(Serialize, Debug, Clone, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct TrashItem {
    pub id: String,
    pub title: String,
    pub deleted_at: String,
    pub word_count: u64,
}

#[tauri::command]
pub fn list_trash(state: tauri::State<'_, crate::State>) -> Result<Vec<TrashItem>> {
    let store = state.0.lock().map_err(|e| e.to_string())?;
    list_at(&store.root)
}

#[tauri::command]
pub fn restore_project(id: String, state: tauri::State<'_, crate::State>) -> Result<()> {
    let store = state.0.lock().map_err(|e| e.to_string())?;
    restore_at(&store.root, &id)
}

fn restore_at(root: &Path, id: &str) -> Result<()> {
    let (deleted, live) = paths(root, id)?;
    ensure_real_directory(&deleted)?;
    if live.exists() {
        return Err(
            "A live project with this identity already exists; nothing was changed.".into(),
        );
    }
    // Refuse to restore a folder whose database cannot be read, leaving it set aside for recovery.
    read_item(&deleted, &id)?;
    fs::rename(&deleted, &live).map_err(|e| e.to_string())
}

/// Called right after a project is set aside: records today's date inside the `.deleted` folder.
/// An existing date is kept; a missing folder is an error and nothing is created.
#[tauri::command]
pub fn trash_mark(id: String, state: tauri::State<'_, crate::State>) -> Result<()> {
    let store = state.0.lock().map_err(|e| e.to_string())?;
    mark_at(&store.root, &id, Utc::now())
}

fn mark_at(root: &Path, id: &str, now: DateTime<Utc>) -> Result<()> {
    let (deleted, _) = paths(root, id)?;
    ensure_real_directory(&deleted)?;
    let date_path = deleted.join("deleted-at.txt");
    match fs::symlink_metadata(&date_path) {
        Ok(_) => Ok(()),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => {
            use std::io::Write;
            fs::OpenOptions::new()
                .write(true)
                .create_new(true)
                .open(&date_path)
                .and_then(|mut file| {
                    file.write_all(now.to_rfc3339_opts(SecondsFormat::Secs, true).as_bytes())
                })
                .map_err(|e| e.to_string())
        }
        Err(error) => Err(error.to_string()),
    }
}

#[tauri::command]
pub fn trash_now(id: String, state: tauri::State<'_, crate::State>) -> Result<()> {
    let store = state.0.lock().map_err(|e| e.to_string())?;
    trash_at(&store.root, &id, move_to_system_trash)
}

fn trash_at(root: &Path, id: &str, move_to_trash: impl FnOnce(&Path) -> Result<()>) -> Result<()> {
    let (deleted, _) = paths(root, id)?;
    ensure_real_directory(&deleted)?;
    read_item(&deleted, &id)?;
    move_to_trash(&deleted)
}

#[tauri::command]
pub fn sweep_trash(days: u32, state: tauri::State<'_, crate::State>) -> Result<u32> {
    let store = state.0.lock().map_err(|e| e.to_string())?;
    sweep_at(&store.root, days, Utc::now(), move_to_system_trash)
}

fn paths(root: &Path, id: &str) -> Result<(PathBuf, PathBuf)> {
    let parsed = Uuid::parse_str(id).map_err(|_| "Invalid project identity.".to_string())?;
    let id = parsed.to_string();
    Ok((root.join(format!("{id}.deleted")), root.join(id)))
}

fn ensure_real_directory(path: &Path) -> Result<()> {
    let metadata = fs::symlink_metadata(path).map_err(|e| e.to_string())?;
    if !metadata.file_type().is_dir() {
        return Err("Set-aside project is not a real folder.".into());
    }
    Ok(())
}

fn list_at(root: &Path) -> Result<Vec<TrashItem>> {
    let mut items = Vec::new();
    for entry in fs::read_dir(root).map_err(|e| e.to_string())? {
        let entry = entry.map_err(|e| e.to_string())?;
        let name = entry.file_name().to_string_lossy().to_string();
        let Some(id) = name.strip_suffix(".deleted") else {
            continue;
        };
        let Ok(parsed) = Uuid::parse_str(id) else {
            continue;
        };
        let path = entry.path();
        if !fs::symlink_metadata(&path).is_ok_and(|metadata| metadata.file_type().is_dir()) {
            continue;
        }
        items.push(read_item(&path, &parsed.to_string())?);
    }
    items.sort_by(|a, b| {
        b.deleted_at
            .cmp(&a.deleted_at)
            .then_with(|| a.title.cmp(&b.title))
    });
    Ok(items)
}

fn read_item(path: &Path, id: &str) -> Result<TrashItem> {
    ensure_real_directory(path)?;
    let date_path = path.join("deleted-at.txt");
    let deleted_at = match fs::symlink_metadata(&date_path) {
        Ok(meta) if meta.file_type().is_file() => {
            let value = fs::read_to_string(date_path).map_err(|e| e.to_string())?;
            DateTime::parse_from_rfc3339(value.trim())
                .map_err(|_| "Set-aside project has an invalid deletion date.".to_string())?;
            value.trim().to_string()
        }
        Ok(_) => return Err("Set-aside project's deletion date is not a regular file.".into()),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => {
            let modified = fs::metadata(path)
                .and_then(|metadata| metadata.modified())
                .map_err(|e| e.to_string())?;
            DateTime::<Utc>::from(modified).to_rfc3339_opts(SecondsFormat::Secs, true)
        }
        Err(error) => return Err(error.to_string()),
    };
    let db_path = path.join("project.sqlite3");
    if !db_path.is_file() {
        return Err("Set-aside project's database is missing.".into());
    }
    let db = Connection::open_with_flags(
        db_path,
        OpenFlags::SQLITE_OPEN_READ_ONLY | OpenFlags::SQLITE_OPEN_NO_MUTEX,
    )
    .map_err(|e| e.to_string())?;
    let header: String = db
        .query_row("SELECT data FROM project WHERE id=?1", [id], |row| {
            row.get(0)
        })
        .map_err(|e| e.to_string())?;
    let header: Value = serde_json::from_str(&header).map_err(|e| e.to_string())?;
    let title = header
        .get("title")
        .and_then(Value::as_str)
        .filter(|title| !title.trim().is_empty())
        .ok_or_else(|| "Set-aside project's title is missing.".to_string())?
        .to_string();
    let entry_ids = header
        .get("entryIds")
        .and_then(Value::as_array)
        .ok_or_else(|| "Set-aside project's entry list is missing.".to_string())?;
    let mut word_count = 0;
    for entry_id in entry_ids.iter().filter_map(Value::as_str) {
        let data: Option<String> = db
            .query_row(
                "SELECT data FROM entries WHERE id=?1 AND kind='section'",
                [entry_id],
                |row| row.get(0),
            )
            .optional()
            .map_err(|e| e.to_string())?;
        if let Some(data) = data {
            let entry: Value = serde_json::from_str(&data).map_err(|e| e.to_string())?;
            word_count += js_word_count(entry.get("text").and_then(Value::as_str).unwrap_or(""));
        }
    }
    Ok(TrashItem {
        id: id.to_string(),
        title,
        deleted_at,
        word_count,
    })
}

fn js_word_count(text: &str) -> u64 {
    let is_space = |c: char| {
        matches!(
            c,
            '\t' | '\n' | '\u{b}' | '\u{c}' | '\r' | ' ' | '\u{a0}' | '\u{1680}' | '\u{2000}'
                ..='\u{200a}'
                    | '\u{2028}'
                    | '\u{2029}'
                    | '\u{202f}'
                    | '\u{205f}'
                    | '\u{3000}'
                    | '\u{feff}'
        )
    };
    text.split(is_space).filter(|word| !word.is_empty()).count() as u64
}

fn sweep_at(
    root: &Path,
    days: u32,
    now: DateTime<Utc>,
    mut move_to_trash: impl FnMut(&Path) -> Result<()>,
) -> Result<u32> {
    let cutoff = now - Duration::days(days as i64);
    let mut swept = 0;
    for entry in fs::read_dir(root).map_err(|e| e.to_string())? {
        let entry = entry.map_err(|e| e.to_string())?;
        let name = entry.file_name().to_string_lossy().to_string();
        let Some(id) = name.strip_suffix(".deleted") else {
            continue;
        };
        if Uuid::parse_str(id).is_err() {
            continue;
        }
        let path = entry.path();
        if !fs::symlink_metadata(&path).is_ok_and(|metadata| metadata.file_type().is_dir()) {
            continue;
        }
        let date_path = path.join("deleted-at.txt");
        let deleted_at = match fs::symlink_metadata(&date_path) {
            Ok(meta) if meta.file_type().is_file() => {
                let text = fs::read_to_string(&date_path).map_err(|e| e.to_string())?;
                DateTime::parse_from_rfc3339(text.trim())
                    .map_err(|_| "Set-aside project has an invalid deletion date.".to_string())?
                    .with_timezone(&Utc)
            }
            Ok(_) => return Err("Set-aside project's deletion date is not a regular file.".into()),
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => {
                read_item(&path, id)?;
                use std::io::Write;
                let mut file = fs::OpenOptions::new()
                    .write(true)
                    .create_new(true)
                    .open(&date_path)
                    .map_err(|e| e.to_string())?;
                file.write_all(now.to_rfc3339_opts(SecondsFormat::Secs, true).as_bytes())
                    .map_err(|e| e.to_string())?;
                continue;
            }
            Err(error) => return Err(error.to_string()),
        };
        if days == 0 {
            continue;
        }
        if deleted_at < cutoff {
            read_item(&path, id)?;
            move_to_trash(&path)?;
            swept += 1;
        }
    }
    Ok(swept)
}

#[cfg(target_os = "macos")]
fn move_to_system_trash(path: &Path) -> Result<()> {
    use objc2_foundation::{NSFileManager, NSURL};
    let url = NSURL::from_file_path(path)
        .ok_or_else(|| "Could not make a file URL for this project.".to_string())?;
    NSFileManager::defaultManager()
        .trashItemAtURL_resultingItemURL_error(&url, None)
        .map_err(|error| error.localizedDescription().to_string())
}

#[cfg(not(target_os = "macos"))]
fn move_to_system_trash(_path: &Path) -> Result<()> {
    Err("Moving projects to the Mac's Trash requires macOS.".into())
}

#[cfg(test)]
mod tests {
    use super::*;
    use rusqlite::params;
    use serde_json::json;
    use tempfile::tempdir;

    const ID: &str = "123e4567-e89b-42d3-a456-426614174000";
    const ENTRY: &str = "123e4567-e89b-42d3-a456-426614174001";
    const ID2: &str = "123e4567-e89b-42d3-a456-426614174002";
    const ENTRY2: &str = "123e4567-e89b-42d3-a456-426614174003";

    fn deleted(root: &Path, deleted_at: Option<&str>) -> PathBuf {
        deleted_for(root, ID, ENTRY, deleted_at)
    }

    fn deleted_for(root: &Path, id: &str, entry_id: &str, deleted_at: Option<&str>) -> PathBuf {
        let path = root.join(format!("{id}.deleted"));
        fs::create_dir_all(&path).unwrap();
        let db = Connection::open(path.join("project.sqlite3")).unwrap();
        db.execute_batch("CREATE TABLE project (id TEXT PRIMARY KEY, data TEXT NOT NULL); CREATE TABLE entries (id TEXT PRIMARY KEY, kind TEXT NOT NULL, data TEXT NOT NULL);").unwrap();
        db.execute(
            "INSERT INTO project (id,data) VALUES (?1,?2)",
            params![
                id,
                json!({"id":id,"title":"Archived draft","entryIds":[entry_id]}).to_string()
            ],
        )
        .unwrap();
        db.execute(
            "INSERT INTO entries (id,kind,data) VALUES (?1,'section',?2)",
            params![
                entry_id,
                json!({"id":entry_id,"text":"one\ttwo\u{00a0}three"}).to_string()
            ],
        )
        .unwrap();
        drop(db);
        if let Some(date) = deleted_at {
            fs::write(path.join("deleted-at.txt"), date).unwrap();
        }
        path
    }

    #[test]
    fn lists_only_deleted_projects_with_read_only_metadata_and_counts() {
        let temp = tempdir().unwrap();
        deleted(temp.path(), Some("2026-11-01T00:00:00Z"));
        fs::create_dir(temp.path().join("not-a-project.deleted")).unwrap();
        let items = list_at(temp.path()).unwrap();
        assert_eq!(
            items,
            vec![TrashItem {
                id: ID.into(),
                title: "Archived draft".into(),
                deleted_at: "2026-11-01T00:00:00Z".into(),
                word_count: 3,
            }]
        );
    }

    #[test]
    fn lists_legacy_folders_using_their_modified_time() {
        let temp = tempdir().unwrap();
        deleted(temp.path(), None);
        let item = list_at(temp.path()).unwrap().remove(0);
        assert!(!item.deleted_at.is_empty());
        assert!(DateTime::parse_from_rfc3339(&item.deleted_at).is_ok());
    }

    #[test]
    fn restore_renames_a_valid_project_and_refuses_to_overwrite() {
        let temp = tempdir().unwrap();
        let set_aside = deleted(temp.path(), Some("2026-11-01T00:00:00Z"));
        restore_at(temp.path(), ID).unwrap();
        assert!(!set_aside.exists());
        assert!(temp.path().join(ID).join("project.sqlite3").is_file());

        fs::rename(temp.path().join(ID), &set_aside).unwrap();
        fs::create_dir(temp.path().join(ID)).unwrap();
        assert!(restore_at(temp.path(), ID)
            .unwrap_err()
            .contains("already exists"));
        assert!(set_aside.join("project.sqlite3").is_file());
    }

    #[test]
    fn sweep_dates_legacy_folders_then_hands_aged_folders_to_injected_trash() {
        let temp = tempdir().unwrap();
        let legacy = deleted(temp.path(), None);
        let aged = deleted_for(temp.path(), ID2, ENTRY2, Some("2026-01-01T00:00:00Z"));
        let now = DateTime::parse_from_rfc3339("2026-12-01T00:00:00Z")
            .unwrap()
            .with_timezone(&Utc);
        let destination = temp.path().join("system-trash");
        fs::create_dir(&destination).unwrap();
        let count = sweep_at(temp.path(), 30, now, |path| {
            fs::rename(path, destination.join(path.file_name().unwrap())).map_err(|e| e.to_string())
        })
        .unwrap();
        assert_eq!(count, 1);
        assert!(legacy.join("deleted-at.txt").is_file());
        assert!(!aged.exists());
        assert!(destination.join(format!("{ID2}.deleted")).is_dir());
    }

    #[test]
    fn mark_writes_the_date_once_and_never_creates_a_folder() {
        let temp = tempdir().unwrap();
        let path = deleted(temp.path(), None);
        let first = DateTime::parse_from_rfc3339("2026-12-01T00:00:00Z")
            .unwrap()
            .with_timezone(&Utc);
        let later = DateTime::parse_from_rfc3339("2026-12-02T00:00:00Z")
            .unwrap()
            .with_timezone(&Utc);
        mark_at(temp.path(), ID, first).unwrap();
        mark_at(temp.path(), ID, later).unwrap();
        assert_eq!(
            fs::read_to_string(path.join("deleted-at.txt")).unwrap(),
            "2026-12-01T00:00:00Z"
        );
        assert!(mark_at(temp.path(), ID2, first).is_err());
        assert!(!temp.path().join(format!("{ID2}.deleted")).exists());
    }

    #[test]
    fn never_sweep_still_dates_new_set_aside_projects() {
        let temp = tempdir().unwrap();
        let path = deleted(temp.path(), None);
        let now = DateTime::parse_from_rfc3339("2026-12-01T00:00:00Z")
            .unwrap()
            .with_timezone(&Utc);
        let count = sweep_at(temp.path(), 0, now, |_| {
            panic!("never must not move projects")
        })
        .unwrap();
        assert_eq!(count, 0);
        assert_eq!(
            fs::read_to_string(path.join("deleted-at.txt")).unwrap(),
            "2026-12-01T00:00:00Z"
        );
    }

    #[test]
    fn sweep_never_erases_when_system_trash_refuses_the_folder() {
        let temp = tempdir().unwrap();
        let path = deleted(temp.path(), Some("2020-01-01T00:00:00Z"));
        let now = Utc::now();
        let result = sweep_at(temp.path(), 30, now, |_| Err("Trash refused".into()));
        assert_eq!(result.unwrap_err(), "Trash refused");
        assert!(path.is_dir());
        assert!(path.join("project.sqlite3").is_file());
    }

    #[test]
    fn trash_now_preserves_a_folder_when_the_system_trash_refuses_it() {
        let temp = tempdir().unwrap();
        let path = deleted(temp.path(), None);
        let result = trash_at(temp.path(), ID, |_| Err("Trash refused".into()));
        assert_eq!(result.unwrap_err(), "Trash refused");
        assert!(path.is_dir());
    }
}
