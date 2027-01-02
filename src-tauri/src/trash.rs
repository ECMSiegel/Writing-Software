//! Set-aside projects: list, restore, hand to the Mac's Trash, and the age sweep.
use crate::store::js_word_count;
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

/// The set-aside projects, and how many more folders could not be read.
#[derive(Serialize, Debug)]
pub struct TrashListing {
    pub items: Vec<TrashItem>,
    pub unreadable: usize,
}

#[tauri::command]
pub fn list_trash(state: tauri::State<'_, crate::State>) -> Result<TrashListing> {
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
/// The date of an earlier deletion is replaced; a missing folder is an error and nothing is created.
#[tauri::command]
pub fn trash_mark(id: String, state: tauri::State<'_, crate::State>) -> Result<()> {
    let store = state.0.lock().map_err(|e| e.to_string())?;
    mark_at(&store.root, &id, Utc::now())
}

fn mark_at(root: &Path, id: &str, now: DateTime<Utc>) -> Result<()> {
    let (deleted, _) = paths(root, id)?;
    ensure_real_directory(&deleted)?;
    write_date(&deleted.join("deleted-at.txt"), now)
}

fn write_date(date_path: &Path, now: DateTime<Utc>) -> Result<()> {
    // A link is not followed: the date would be written over some other file.
    if fs::symlink_metadata(date_path).is_ok_and(|meta| meta.file_type().is_symlink()) {
        return Err("Set-aside project's deletion date is not a regular file.".into());
    }
    fs::write(date_path, now.to_rfc3339_opts(SecondsFormat::Secs, true)).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn trash_now(id: String, state: tauri::State<'_, crate::State>) -> Result<()> {
    let store = state.0.lock().map_err(|e| e.to_string())?;
    trash_at(&store.root, &id, move_to_system_trash)
}

fn trash_at(root: &Path, id: &str, move_to_trash: impl FnOnce(&Path) -> Result<()>) -> Result<()> {
    let (deleted, _) = paths(root, id)?;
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

/// Every set-aside folder: its project's id, that id as the folder's name spells it, and its path.
fn set_aside_folders(root: &Path) -> Result<Vec<(Uuid, String, PathBuf)>> {
    let mut folders = Vec::new();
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
        if fs::symlink_metadata(&path).is_ok_and(|metadata| metadata.file_type().is_dir()) {
            folders.push((parsed, id.to_string(), path));
        }
    }
    Ok(folders)
}

fn list_at(root: &Path) -> Result<TrashListing> {
    let mut items = Vec::new();
    let mut unreadable = 0;
    for (id, _, path) in set_aside_folders(root)? {
        match read_item(&path, &id.to_string()) {
            Ok(item) => items.push(item),
            Err(_) => unreadable += 1,
        }
    }
    items.sort_by(|a, b| {
        b.deleted_at
            .cmp(&a.deleted_at)
            .then_with(|| a.title.cmp(&b.title))
    });
    Ok(TrashListing { items, unreadable })
}

fn read_item(path: &Path, id: &str) -> Result<TrashItem> {
    ensure_real_directory(path)?;
    let date_path = path.join("deleted-at.txt");
    // A missing or damaged date does not make the project unreadable: the folder's own time stands in.
    let noted = fs::symlink_metadata(&date_path)
        .ok()
        .filter(|meta| meta.file_type().is_file())
        .and_then(|_| fs::read_to_string(&date_path).ok())
        .map(|value| value.trim().to_string())
        .filter(|value| DateTime::parse_from_rfc3339(value).is_ok());
    let deleted_at = match noted {
        Some(date) => date,
        None => {
            let modified = fs::metadata(path)
                .and_then(|metadata| metadata.modified())
                .map_err(|e| e.to_string())?;
            DateTime::<Utc>::from(modified).to_rfc3339_opts(SecondsFormat::Secs, true)
        }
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

fn sweep_at(
    root: &Path,
    days: u32,
    now: DateTime<Utc>,
    mut move_to_trash: impl FnMut(&Path) -> Result<()>,
) -> Result<u32> {
    let cutoff = now - Duration::days(days as i64);
    let mut swept = 0;
    // One folder that is refused does not stop the others; the first refusal is answered at the end.
    let mut refused = None;
    for (_, id, path) in set_aside_folders(root)? {
        let date_path = path.join("deleted-at.txt");
        let deleted_at = match fs::symlink_metadata(&date_path) {
            Ok(meta) if meta.file_type().is_file() => {
                // A date that cannot be written may be the one of an earlier deletion: it counts for nothing.
                if fs::OpenOptions::new().write(true).open(&date_path).is_err() {
                    continue;
                }
                let text = fs::read_to_string(&date_path).unwrap_or_default();
                let Ok(date) = DateTime::parse_from_rfc3339(text.trim()) else {
                    continue;
                };
                date.with_timezone(&Utc)
            }
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => {
                if read_item(&path, &id).is_err() {
                    continue;
                }
                if let Err(error) = write_date(&date_path, now) {
                    refused.get_or_insert(error);
                }
                continue;
            }
            // Nobody can tell how long it has been here: it stays, and the others go on.
            _ => continue,
        };
        if days == 0 {
            continue;
        }
        // Writing younger than the date: that is the date of an earlier deletion, which 0.7.0 kept. It waits its days too.
        let written = fs::metadata(path.join("project.sqlite3")).and_then(|meta| meta.modified());
        let old = deleted_at < cutoff && written.is_ok_and(|at| DateTime::<Utc>::from(at) < cutoff);
        if old && read_item(&path, &id).is_ok() {
            match move_to_trash(&path) {
                Ok(()) => swept += 1,
                Err(error) => {
                    refused.get_or_insert(error);
                }
            }
        }
    }
    refused.map_or(Ok(swept), Err)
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
            set_aside_on(&path, date);
        }
        path
    }

    /// Dates the folder, and its last writing with it: nothing is written into a project after it is deleted.
    fn set_aside_on(path: &Path, date: &str) {
        fs::write(path.join("deleted-at.txt"), date).unwrap();
        let db = fs::OpenOptions::new()
            .write(true)
            .open(path.join("project.sqlite3"));
        if let (Ok(db), Ok(date)) = (db, DateTime::parse_from_rfc3339(date)) {
            db.set_modified(date.into()).unwrap();
        }
    }

    #[test]
    fn lists_only_deleted_projects_with_read_only_metadata_and_counts() {
        let temp = tempdir().unwrap();
        deleted(temp.path(), Some("2026-11-01T00:00:00Z"));
        fs::create_dir(temp.path().join("not-a-project.deleted")).unwrap();
        let listing = list_at(temp.path()).unwrap();
        assert_eq!(listing.unreadable, 0);
        assert_eq!(
            listing.items,
            vec![TrashItem {
                id: ID.into(),
                title: "Archived draft".into(),
                deleted_at: "2026-11-01T00:00:00Z".into(),
                word_count: 3,
            }]
        );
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
    fn mark_writes_the_date_of_this_deletion_and_never_creates_a_folder() {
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
            "2026-12-02T00:00:00Z"
        );
        assert!(mark_at(temp.path(), ID2, first).is_err());
        assert!(!temp.path().join(format!("{ID2}.deleted")).exists());
    }

    /// The three ways a folder cannot be read: no database, a damaged one, no title.
    fn unreadable(root: &Path, date: Option<&str>) -> Vec<PathBuf> {
        let empty = root.join("123e4567-e89b-42d3-a456-426614174010.deleted");
        fs::create_dir(&empty).unwrap();
        let damaged = root.join("123e4567-e89b-42d3-a456-426614174011.deleted");
        fs::create_dir(&damaged).unwrap();
        fs::write(damaged.join("project.sqlite3"), "not a database").unwrap();
        let untitled_id = "123e4567-e89b-42d3-a456-426614174012";
        let untitled = deleted_for(root, untitled_id, ENTRY, None);
        Connection::open(untitled.join("project.sqlite3"))
            .unwrap()
            .execute("UPDATE project SET data='{\"entryIds\":[]}'", [])
            .unwrap();
        let all = vec![empty, damaged, untitled];
        for path in all.iter().filter(|_| date.is_some()) {
            set_aside_on(path, date.unwrap());
        }
        all
    }

    #[test]
    fn unreadable_folders_do_not_hide_the_other_deleted_projects() {
        let temp = tempdir().unwrap();
        unreadable(temp.path(), None);
        deleted(temp.path(), Some("2026-11-01T00:00:00Z"));
        let listing = list_at(temp.path()).unwrap();
        assert_eq!(listing.items.len(), 1);
        assert_eq!(listing.items[0].id, ID);
        assert_eq!(listing.unreadable, 3);
        restore_at(temp.path(), ID).unwrap();
        assert!(temp.path().join(ID).join("project.sqlite3").is_file());
    }

    #[test]
    fn the_sweep_passes_over_unreadable_folders_and_never_moves_or_changes_them() {
        for date in [None, Some("2020-01-01T00:00:00Z")] {
            let temp = tempdir().unwrap();
            let kept = unreadable(temp.path(), date);
            let undated = deleted(temp.path(), None);
            let aged = deleted_for(temp.path(), ID2, ENTRY2, Some("2020-01-01T00:00:00Z"));
            let mut moved = vec![];
            let count = sweep_at(temp.path(), 30, Utc::now(), |path| {
                moved.push(path.to_path_buf());
                Ok(())
            })
            .unwrap();
            assert_eq!((count, moved), (1, vec![aged]));
            assert!(undated.join("deleted-at.txt").is_file());
            for path in kept {
                assert!(path.is_dir());
                assert_eq!(path.join("deleted-at.txt").exists(), date.is_some());
            }
        }
    }

    #[test]
    fn a_damaged_date_does_not_make_a_readable_project_unreadable() {
        // An empty date is what a full disk leaves behind while the project is set aside.
        for date in ["", "not a date"] {
            let temp = tempdir().unwrap();
            let path = deleted(temp.path(), Some(date));
            let listing = list_at(temp.path()).unwrap();
            assert_eq!((listing.items.len(), listing.unreadable), (1, 0));
            assert!(DateTime::parse_from_rfc3339(&listing.items[0].deleted_at).is_ok());
            // How long it has been here is not known, so the sweep leaves it as it is.
            let count = sweep_at(temp.path(), 7, Utc::now(), |_| panic!("moved")).unwrap();
            assert_eq!(count, 0);
            assert_eq!(
                fs::read_to_string(path.join("deleted-at.txt")).unwrap(),
                date
            );
            restore_at(temp.path(), ID).unwrap();
        }
    }

    /// A live project that was deleted and restored long ago: 0.7.0 leaves the old date in its folder.
    fn restored_long_ago(root: &Path) -> (crate::store::Store, PathBuf) {
        let set_aside = deleted(root, Some("2020-01-01T00:00:00Z"));
        restore_at(root, ID).unwrap();
        (crate::store::Store::new(root.into()).unwrap(), set_aside)
    }

    #[test]
    fn a_project_deleted_again_starts_its_days_anew() {
        for marked in [true, false] {
            let temp = tempdir().unwrap();
            let (mut store, path) = restored_long_ago(temp.path());
            let now = Utc::now();
            store.delete(ID).unwrap();
            // Without the mark: "Set aside" on the Projects page, or a stop right after the deletion.
            if marked {
                mark_at(temp.path(), ID, now).unwrap();
            }
            let count = sweep_at(temp.path(), 30, now, |_| panic!("moved")).unwrap();
            assert_eq!(count, 0);
            assert_eq!(
                fs::read_to_string(path.join("deleted-at.txt")).unwrap(),
                now.to_rfc3339_opts(SecondsFormat::Secs, true)
            );
            // Undo, and deleted once more.
            restore_at(temp.path(), ID).unwrap();
            store.delete(ID).unwrap();
            assert!(!path.join("deleted-at.txt").exists());
        }
    }

    #[cfg(unix)]
    fn allow(path: &Path, mode: u32) {
        use std::os::unix::fs::PermissionsExt;
        fs::set_permissions(path, fs::Permissions::from_mode(mode)).unwrap();
    }

    /// Whether this system renames a folder that refuses to be written. macOS 15, which GitHub's checks run on,
    /// does not: its rename needs write permission on the folder itself. Linux and later macOS do.
    #[cfg(unix)]
    fn renames_a_folder_that_refuses_writing() -> bool {
        let temp = tempdir().unwrap();
        let (from, to) = (temp.path().join("a"), temp.path().join("b"));
        fs::create_dir(&from).unwrap();
        allow(&from, 0o555);
        let renamed = fs::rename(&from, &to).is_ok();
        allow(if renamed { &to } else { &from }, 0o755);
        renamed
    }

    #[cfg(unix)]
    #[test]
    fn an_old_date_that_cannot_be_replaced_never_sweeps_the_project() {
        let set_aside = renames_a_folder_that_refuses_writing();
        let temp = tempdir().unwrap();
        let (mut store, path) = restored_long_ago(temp.path());
        let live = temp.path().join(ID);
        allow(&live.join("deleted-at.txt"), 0o444);
        allow(&live, 0o555);
        let deleting = store.delete(ID);
        let marking = mark_at(temp.path(), ID, Utc::now());
        let mut moved = 0;
        let count = sweep_at(temp.path(), 30, Utc::now(), |_| {
            moved += 1;
            Ok(())
        });
        // Where the system will not rename the folder, the deletion is refused and the project stays where it
        // was. Set aside or not, its old date must never sweep it, and it stays whole.
        let (here, gone) = if deleting.is_ok() {
            (&path, &live)
        } else {
            (&live, &path)
        };
        allow(here, 0o755);
        assert_eq!(deleting.is_ok(), set_aside, "{deleting:?}");
        assert!(!gone.exists());
        assert!(marking.is_err());
        assert_eq!((count, moved), (Ok(0), 0));
        assert!(read_item(here, ID).is_ok());
        assert_eq!(
            fs::read_to_string(here.join("deleted-at.txt")).unwrap(),
            "2020-01-01T00:00:00Z"
        );
    }

    #[cfg(unix)]
    #[test]
    fn the_sweep_goes_on_past_a_refused_folder_and_a_date_that_cannot_be_written() {
        let temp = tempdir().unwrap();
        let undated = deleted(temp.path(), None);
        allow(&undated, 0o555);
        for n in 0..8 {
            let id = format!("123e4567-e89b-42d3-a456-42661417402{n}");
            deleted_for(temp.path(), &id, ENTRY, Some("2020-01-01T00:00:00Z"));
        }
        let mut asked = 0;
        let result = sweep_at(temp.path(), 30, Utc::now(), |_| {
            asked += 1;
            if asked == 1 {
                return Err("Trash refused".into());
            }
            Ok(())
        });
        allow(&undated, 0o755);
        assert_eq!(asked, 8);
        assert!(result.is_err());
        assert!(!undated.join("deleted-at.txt").exists());
    }

    /// Folders that 0.7.0 set aside a second time still hold the date of the first deletion.
    #[test]
    fn an_old_date_older_than_the_writing_itself_never_sweeps_the_project() {
        let temp = tempdir().unwrap();
        let (_, set_aside) = restored_long_ago(temp.path());
        let live = temp.path().join(ID);
        // Written in after it was restored, then deleted again the way 0.7.0 did it: the first date is kept.
        Connection::open(live.join("project.sqlite3"))
            .unwrap()
            .execute("CREATE TABLE later (id)", [])
            .unwrap();
        fs::rename(&live, &set_aside).unwrap();
        let count = sweep_at(temp.path(), 30, Utc::now(), |_| panic!("moved")).unwrap();
        assert_eq!(count, 0);
        // Its days are counted from the writing, so it does go in the end.
        let later = Utc::now() + Duration::days(31);
        assert_eq!(sweep_at(temp.path(), 30, later, |_| Ok(())).unwrap(), 1);
    }

    #[cfg(unix)]
    #[test]
    fn a_date_file_that_is_a_link_is_never_written_through() {
        let temp = tempdir().unwrap();
        let path = deleted(temp.path(), None);
        let elsewhere = temp.path().join("chapter.txt");
        fs::write(&elsewhere, "words").unwrap();
        std::os::unix::fs::symlink(&elsewhere, path.join("deleted-at.txt")).unwrap();
        assert!(mark_at(temp.path(), ID, Utc::now()).is_err());
        assert_eq!(fs::read_to_string(&elsewhere).unwrap(), "words");
        let count = sweep_at(temp.path(), 30, Utc::now(), |_| panic!("moved")).unwrap();
        assert_eq!(count, 0);
        assert_eq!(list_at(temp.path()).unwrap().items.len(), 1);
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
