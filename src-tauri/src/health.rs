//! Is this project safely stored? Reads only: it never creates, repairs or deletes anything.
use crate::store::Store;
use rusqlite::{Connection, OptionalExtension};
use serde::Serialize;
use std::path::Path;

#[derive(Serialize, Debug, Clone, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Health {
    /// None when the database could not be read (a damaged file).
    pub saved_at: Option<String>,
    /// None when the database could not be read (a damaged file).
    pub revision: Option<i64>,
    pub check: String,
    pub safety_copy_at: Option<String>,
    pub readable_copy_current: bool,
}

/// Reads a project's health. Only reads: the database is opened read-only and no file is written.
fn health_of(store: &Store, id: &str) -> Result<Health, String> {
    let db = store.read_only(id)?;
    let dir = store.dir(id)?;
    health_from(&db, &dir, id)
}

/// The read the command makes. The store lock is held only while the handles are taken, never
/// for the queries or the check, so a slow check never makes a save wait.
fn handles(store: &Store, id: &str) -> Result<(Connection, std::path::PathBuf), String> {
    Ok((store.read_only(id)?, store.dir(id)?))
}

/// The health facts from an open read-only database. The storage check runs first, so a damaged
/// file is reported as a problem rather than failing the whole read.
fn health_from(db: &Connection, dir: &Path, id: &str) -> Result<Health, String> {
    let check = match db.query_row("PRAGMA quick_check", [], |r| r.get::<_, String>(0)) {
        Ok(text) => text,
        Err(e) => e.to_string(),
    };
    if check != "ok" {
        return Ok(Health {
            saved_at: None,
            revision: None,
            check,
            safety_copy_at: None,
            readable_copy_current: false,
        });
    }
    let (revision, saved_at): (i64, i64) = db
        .query_row("SELECT revision, saved_at FROM project WHERE id=?1", [id], |r| Ok((r.get(0)?, r.get(1)?)))
        .map_err(|e| e.to_string())?;
    // Safety copies are the snapshots the app takes before a restore or a merge ("Before ...").
    // Newest by time, not by row: rowids can change on VACUUM, and the stamp is what the person sees.
    let safety_copy_at: Option<String> = db
        .query_row(
            "SELECT created_at FROM snapshots WHERE name LIKE 'Before %' ORDER BY created_at DESC LIMIT 1",
            [],
            |r| r.get(0),
        )
        .optional()
        .map_err(|e| e.to_string())?;
    let saved_at = chrono::DateTime::from_timestamp(saved_at, 0)
        .ok_or_else(|| "The save time is out of range.".to_string())?
        .to_rfc3339();
    // The portable project.json must exist and carry the same revision as the database.
    let mirror = dir.join("project.json");
    let mirror_revision = std::fs::read(&mirror)
        .ok()
        .and_then(|bytes| serde_json::from_slice::<serde_json::Value>(&bytes).ok())
        .and_then(|v| v.get("revision").and_then(serde_json::Value::as_i64));
    Ok(Health {
        saved_at: Some(saved_at),
        revision: Some(revision),
        check,
        safety_copy_at,
        readable_copy_current: mirror_revision == Some(revision),
    })
}

#[tauri::command]
pub fn project_health(id: String, state: tauri::State<crate::State>) -> Result<Health, String> {
    let (db, dir) = {
        let store = state.0.lock().map_err(|e| e.to_string())?;
        handles(&store, &id)?
    };
    health_from(&db, &dir, &id)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::store::{Entry, Project};
    use uuid::Uuid;

    fn project() -> Project {
        let id = Uuid::new_v4().to_string();
        Project {
            id: Uuid::new_v4().to_string(),
            title: "Essay".into(),
            created_at: "2026-10-14".into(),
            updated_at: "2026-10-14".into(),
            revision: 1,
            order: vec![id.clone()],
            extra: Default::default(),
            entries: vec![Entry {
                id,
                kind: "section".into(),
                title: "Opening".into(),
                content: serde_json::json!({"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"Keep this."}]}]}),
                text: "Keep this.".into(),
                updated_at: "2026-10-14".into(),
                origin: None,
                extra: Default::default(),
            }],
        }
    }

    /// Runs the mirror pass the app runs after a save, so project.json exists as it does in use.
    fn mirrored(s: Store, id: &str) -> Store {
        let store = std::sync::Mutex::new(s);
        let results = crate::store::sync_mirrors(&store, &std::sync::Mutex::new(()), Some(id));
        assert!(results.iter().all(|(_, r)| r.is_ok()), "mirror pass failed: {results:?}");
        store.into_inner().unwrap()
    }

    /// Every file under the project folder with its size, except SQLite's own -wal and -shm
    /// sidecars, which SQLite creates on any read of a WAL database.
    fn listing(dir: &std::path::Path) -> Vec<(String, u64)> {
        let mut out = vec![];
        let mut stack = vec![dir.to_path_buf()];
        while let Some(d) = stack.pop() {
            for item in std::fs::read_dir(&d).unwrap() {
                let path = item.unwrap().path();
                if path.is_dir() {
                    stack.push(path);
                } else if !path.to_string_lossy().ends_with("-wal") && !path.to_string_lossy().ends_with("-shm") {
                    let len = std::fs::metadata(&path).unwrap().len();
                    out.push((path.strip_prefix(dir).unwrap().display().to_string(), len));
                }
            }
        }
        out.sort();
        out
    }

    #[test]
    fn a_saved_project_reports_its_revision_time_check_and_readable_copy() {
        let t = tempfile::tempdir().unwrap();
        let mut s = Store::new(t.path().into()).unwrap();
        let p = project();
        s.save(&p).unwrap();
        let s = mirrored(s, &p.id);
        let h = health_of(&s, &p.id).unwrap();
        assert_eq!(h.revision, Some(1));
        assert_eq!(h.check, "ok");
        assert!(h.readable_copy_current, "project.json is written on save and matches the revision");
        assert_eq!(h.safety_copy_at, None, "no safety copy has been made yet");
        let saved_at = h.saved_at.expect("a readable database has a save time");
        assert!(chrono::DateTime::parse_from_rfc3339(&saved_at).is_ok(), "saved_at is RFC 3339: {saved_at}");
    }

    #[test]
    fn the_latest_before_snapshot_is_the_safety_copy() {
        let t = tempfile::tempdir().unwrap();
        let mut s = Store::new(t.path().into()).unwrap();
        let p = project();
        s.save(&p).unwrap();
        s.snapshot(&p.id, "Earlier draft").unwrap();
        assert_eq!(health_of(&s, &p.id).unwrap().safety_copy_at, None, "an ordinary snapshot is not a safety copy");
        s.snapshot(&p.id, "Before restoring Earlier draft").unwrap();
        assert!(health_of(&s, &p.id).unwrap().safety_copy_at.is_some());
    }

    #[test]
    fn a_missing_project_json_means_the_readable_copy_is_not_current() {
        let t = tempfile::tempdir().unwrap();
        let mut s = Store::new(t.path().into()).unwrap();
        let p = project();
        s.save(&p).unwrap();
        let s = mirrored(s, &p.id);
        std::fs::remove_file(t.path().join(&p.id).join("project.json")).unwrap();
        assert!(!health_of(&s, &p.id).unwrap().readable_copy_current);
    }

    #[test]
    fn reading_health_changes_no_file() {
        let t = tempfile::tempdir().unwrap();
        let mut s = Store::new(t.path().into()).unwrap();
        let p = project();
        s.save(&p).unwrap();
        let s = mirrored(s, &p.id);
        let dir = t.path().join(&p.id);
        let before = listing(&dir);
        let db_bytes = std::fs::read(dir.join("project.sqlite3")).unwrap();
        health_of(&s, &p.id).unwrap();
        assert_eq!(listing(&dir), before, "health never writes, repairs or creates files");
        assert_eq!(std::fs::read(dir.join("project.sqlite3")).unwrap(), db_bytes, "the database bytes are untouched");
    }

    #[test]
    fn a_project_without_a_database_is_an_error_and_nothing_is_created() {
        let t = tempfile::tempdir().unwrap();
        let s = Store::new(t.path().into()).unwrap();
        let id = Uuid::new_v4().to_string();
        assert!(health_of(&s, &id).is_err());
        assert!(!t.path().join(&id).exists(), "no folder is created for a missing project");
        assert!(health_of(&s, "not-a-uuid").is_err());
    }

    #[test]
    fn a_damaged_database_reports_a_problem_instead_of_an_error() {
        let t = tempfile::tempdir().unwrap();
        let mut s = Store::new(t.path().into()).unwrap();
        let p = project();
        s.save(&p).unwrap();
        // Damage a copy of the saved database in place, from the header onward.
        let db_path = t.path().join(&p.id).join("project.sqlite3");
        let mut bytes = std::fs::read(&db_path).unwrap();
        for b in bytes.iter_mut().skip(100) {
            *b = 0xFF;
        }
        std::fs::write(&db_path, &bytes).unwrap();
        let h = health_of(&s, &p.id).expect("a damaged file is reported in the result, not as an error");
        assert_ne!(h.check, "ok", "the damage is flagged as a problem");
        assert!(!h.check.is_empty());
    }

    #[test]
    fn the_safety_copy_is_the_newest_before_snapshot_by_time_not_by_row_order() {
        let t = tempfile::tempdir().unwrap();
        let mut s = Store::new(t.path().into()).unwrap();
        let p = project();
        s.save(&p).unwrap();
        s.snapshot(&p.id, "Before restoring A").unwrap();
        s.snapshot(&p.id, "Before restoring B").unwrap();
        // The later row (B) holds the older time, so row order and time order disagree.
        let db = rusqlite::Connection::open(t.path().join(&p.id).join("project.sqlite3")).unwrap();
        db.execute("UPDATE snapshots SET created_at='2026-11-01T00:00:00+00:00' WHERE name='Before restoring B'", [])
            .unwrap();
        db.execute("UPDATE snapshots SET created_at='2026-11-30T00:00:00+00:00' WHERE name='Before restoring A'", [])
            .unwrap();
        drop(db);
        assert_eq!(
            health_of(&s, &p.id).unwrap().safety_copy_at.as_deref(),
            Some("2026-11-30T00:00:00+00:00"),
            "the newest safety copy by time wins"
        );
    }
}
