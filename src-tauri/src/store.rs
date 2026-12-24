use rusqlite::{params, Connection, OptionalExtension, Transaction, TransactionBehavior};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::{
    collections::{HashMap, HashSet},
    fs::{self, File},
    io::Write,
    path::{Path, PathBuf},
    sync::Mutex,
};
use uuid::Uuid;
use crate::assets::{self, Asset, AssetUpload};

type Result<T> = std::result::Result<T, String>;
fn err(e: impl std::fmt::Display) -> String {
    e.to_string()
}
const SCHEMA_VERSION: i64 = 3;
/// Upper bound on automatic history rows, whatever the time buckets allow.
const HISTORY_CAP: usize = 2000;
const TABLES: &str = "
    CREATE TABLE project (id TEXT PRIMARY KEY, revision INTEGER NOT NULL, saved_at INTEGER NOT NULL, data TEXT NOT NULL);
    CREATE TABLE entries (id TEXT PRIMARY KEY, kind TEXT NOT NULL, data TEXT NOT NULL, blob INTEGER);
    CREATE TABLE history (revision INTEGER PRIMARY KEY, saved_at INTEGER NOT NULL, header TEXT NOT NULL);
    CREATE TABLE history_blobs (id INTEGER PRIMARY KEY, entry_id TEXT NOT NULL, data TEXT NOT NULL);
    CREATE TABLE history_entries (revision INTEGER NOT NULL, entry_id TEXT NOT NULL, blob INTEGER NOT NULL, PRIMARY KEY (revision, entry_id));
    CREATE INDEX history_entries_blob ON history_entries(blob);";
/// Content-addressed images; never deleted, so history and snapshots keep working.
const ASSETS: &str = "
    CREATE TABLE assets (id TEXT PRIMARY KEY, mime TEXT NOT NULL, byte_length INTEGER NOT NULL, width INTEGER NOT NULL, height INTEGER NOT NULL, data BLOB NOT NULL, created_at INTEGER NOT NULL);";
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Entry {
    pub id: String,
    pub kind: String,
    pub title: String,
    pub content: Value,
    pub text: String,
    pub updated_at: String,
    pub origin: Option<Value>,
    #[serde(flatten)]
    pub extra: serde_json::Map<String, Value>,
}
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Project {
    pub id: String,
    pub title: String,
    pub created_at: String,
    pub updated_at: String,
    pub revision: i64,
    pub order: Vec<String>,
    pub entries: Vec<Entry>,
    #[serde(flatten)]
    pub extra: serde_json::Map<String, Value>,
}
/// The project row: everything except entry bodies, with entry ids in display order.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Header {
    pub id: String,
    pub title: String,
    pub created_at: String,
    pub updated_at: String,
    pub revision: i64,
    pub order: Vec<String>,
    pub entry_ids: Vec<String>,
    #[serde(flatten)]
    pub extra: serde_json::Map<String, Value>,
}
/// One save: the new header plus the entries that changed since `base_revision`
/// (or every entry when the frontend does not know what is on disk).
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Change {
    pub header: Header,
    pub entries: Vec<Entry>,
    pub base_revision: Option<i64>,
}
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Summary {
    pub created_at: String,
    pub id: String,
    pub title: String,
    pub updated_at: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub word_count: Option<u64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub section_count: Option<u64>,
}
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Listing {
    pub projects: Vec<Summary>,
    pub damaged: Vec<String>,
}
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Version {
    pub id: String,
    pub name: String,
    pub created_at: String,
}
/// How a complete project file is put in place: as a new project, or over the one it came from.
#[derive(Debug, Clone, Copy, Deserialize, PartialEq)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum ImportMode {
    Create,
    #[serde(rename_all = "camelCase")]
    Replace { expect_revision: i64 },
}
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportedVersion {
    pub key: String,
    pub name: String,
    pub created_at: String,
    pub project: Project,
}
/// A complete project file, ready to be written in one piece.
#[derive(Debug, Clone)]
pub struct ImportBundle {
    pub mode: ImportMode,
    pub change: Change,
    pub versions: Vec<ImportedVersion>,
    pub assets: Vec<Asset>,
    /// PDFs and page copies the source itself lacked.
    pub allowed_missing: Vec<String>,
}
/// The app sends a complete project as one run of bytes: the length of a list (u32, little end first), the list in
/// JSON, then the files it names end to end. As numbers in a JSON list the files would take gigabytes on the way.
pub fn decode_import(body: &[u8]) -> Result<ImportBundle> {
    #[derive(Deserialize)]
    struct Named {
        id: String,
        meta: assets::AssetMeta,
    }
    #[derive(Deserialize)]
    #[serde(rename_all = "camelCase")]
    struct List {
        mode: ImportMode,
        change: Change,
        versions: Vec<ImportedVersion>,
        assets: Vec<Named>,
        allowed_missing: Vec<String>,
    }
    let cut_short = || "The project arrived incomplete, so nothing was imported.".to_string();
    let (length, rest) = body.split_first_chunk::<4>().ok_or_else(cut_short)?;
    let (list, mut rest) = rest.split_at_checked(u32::from_le_bytes(*length) as usize).ok_or_else(cut_short)?;
    let list: List = serde_json::from_slice(list).map_err(err)?;
    let mut files = vec![];
    for named in list.assets {
        let (bytes, after) = rest.split_at_checked(named.meta.byte_length as usize).ok_or_else(cut_short)?;
        files.push(assets::verify_bytes(&named.id, &named.meta, bytes.to_vec())?);
        rest = after;
    }
    if !rest.is_empty() {
        return Err(cut_short());
    }
    Ok(ImportBundle {
        mode: list.mode,
        change: list.change,
        versions: list.versions,
        assets: files,
        allowed_missing: list.allowed_missing,
    })
}
/// Names the files a refused import could not do without.
fn lacking(mut ids: Vec<&str>) -> String {
    ids.sort_unstable();
    let short: Vec<&str> = ids.iter().map(|id| id.get(..8).unwrap_or(id)).collect();
    let files = if ids.len() == 1 { "1 file it needs" } else { &format!("{} files it needs", ids.len()) };
    format!("This file is missing {files}, so nothing was imported: {}.", short.join(", "))
}
impl Project {
    fn header(&self) -> Header {
        Header {
            id: self.id.clone(),
            title: self.title.clone(),
            created_at: self.created_at.clone(),
            updated_at: self.updated_at.clone(),
            revision: self.revision,
            order: self.order.clone(),
            entry_ids: self.entries.iter().map(|e| e.id.clone()).collect(),
            extra: self.extra.clone(),
        }
    }
    fn assemble(h: Header, mut entries: HashMap<String, Entry>) -> Result<Project> {
        let entries = h
            .entry_ids
            .iter()
            .map(|id| {
                entries.remove(id).ok_or_else(|| {
                    "Project database is missing an entry. Restore a backup or import project.json; no files were replaced.".to_string()
                })
            })
            .collect::<Result<_>>()?;
        Ok(Project {
            id: h.id,
            title: h.title,
            created_at: h.created_at,
            updated_at: h.updated_at,
            revision: h.revision,
            order: h.order,
            entries,
            extra: h.extra,
        })
    }
}

pub struct Store {
    pub root: PathBuf,
    /// Projects whose project.json and text copies are behind SQLite.
    dirty: HashSet<String>,
}
impl Store {
    pub fn new(root: PathBuf) -> Result<Self> {
        fs::create_dir_all(&root).map_err(err)?;
        Ok(Self {
            root,
            dirty: HashSet::new(),
        })
    }
    /// A second handle on the same files for reading outside the store lock.
    fn reader(&self) -> Store {
        Store {
            root: self.root.clone(),
            dirty: HashSet::new(),
        }
    }
    pub(crate) fn dir(&self, id: &str) -> Result<PathBuf> {
        Uuid::parse_str(id).map_err(err)?;
        Ok(self.root.join(id))
    }
    /// A read-only handle on a project's database for the search, peek and health files.
    /// It never creates, migrates or writes anything.
    #[allow(dead_code)]
    pub(crate) fn read_only(&self, id: &str) -> Result<Connection> {
        let path = self.dir(id)?.join("project.sqlite3");
        if !path.is_file() {
            return Err("Project database is missing.".into());
        }
        Connection::open_with_flags(
            path,
            rusqlite::OpenFlags::SQLITE_OPEN_READ_ONLY | rusqlite::OpenFlags::SQLITE_OPEN_NO_MUTEX,
        )
        .map_err(err)
    }
    fn connect(&self, id: &str, create: bool) -> Result<Connection> {
        let dir = self.dir(id)?;
        if !create && !dir.join("project.sqlite3").is_file() {
            return Err("Project database is missing. Restore a backup or import project.json; no files were replaced.".into());
        }
        fs::create_dir_all(dir.join("attachments")).map_err(err)?;
        let mut db = Connection::open(dir.join("project.sqlite3")).map_err(err)?;
        db.busy_timeout(std::time::Duration::from_secs(5))
            .map_err(err)?;
        let version: i64 = db
            .pragma_query_value(None, "user_version", |r| r.get(0))
            .map_err(err)?;
        if version > SCHEMA_VERSION {
            return Err("This project was saved by a newer version of Writing Software. Update the app to open it.".into());
        }
        db.execute_batch(
            "PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA foreign_keys=ON;",
        )
        .map_err(err)?;
        #[cfg(target_os = "macos")]
        db.execute_batch("PRAGMA fullfsync=ON; PRAGMA checkpoint_fullfsync=ON;")
            .map_err(err)?;
        #[cfg(feature = "native-smoke")]
        if crate::smoke::take_fault(crate::smoke::Fault::FullFsyncOff) {
            db.pragma_update(None, "fullfsync", false).map_err(err)?;
        }
        match version {
            0 => db
                .execute_batch(&format!(
                    "BEGIN IMMEDIATE; {TABLES}
    CREATE TABLE snapshots (id TEXT PRIMARY KEY, name TEXT NOT NULL, created_at TEXT NOT NULL, data TEXT NOT NULL);{ASSETS}
    PRAGMA user_version={SCHEMA_VERSION}; COMMIT;"
                ))
                .map_err(err)?,
            1 => {
                migrate_v1(&mut db)?;
                migrate_v2(&mut db, &dir)?;
            }
            2 => migrate_v2(&mut db, &dir)?,
            _ => {}
        }
        Ok(db)
    }
    pub fn list(&self) -> Result<Listing> {
        let mut projects = vec![];
        let mut damaged = vec![];
        for item in fs::read_dir(&self.root).map_err(err)? {
            let item = item.map_err(err)?;
            let id = item.file_name().to_string_lossy().to_string();
            if Uuid::parse_str(&id).is_err() || !item.path().is_dir() {
                continue;
            }
            match self.connect(&id, false).and_then(|db| {
                // One read transaction, so the header and the counts come from the same revision.
                let db = db.unchecked_transaction().map_err(err)?;
                let h = read_header(&db, &id)?;
                let counts = manuscript_counts(&db, &h);
                Ok((h, counts))
            }) {
                Ok((h, counts)) => projects.push(Summary {
                    word_count: counts.map(|c| c.0),
                    section_count: counts.map(|c| c.1),
                    created_at: h.created_at,
                    id: h.id,
                    title: h.title,
                    updated_at: h.updated_at,
                }),
                Err(_) => damaged.push(id),
            }
        }
        projects.sort_by(|a, b| b.updated_at.cmp(&a.updated_at));
        damaged.sort();
        Ok(Listing { projects, damaged })
    }
    pub fn read_library(&self) -> Result<Option<String>> {
        let path = self.root.join("library.json");
        match fs::read_to_string(&path) {
            Ok(data) => {
                serde_json::from_str::<Value>(&data).map_err(err)?;
                Ok(Some(data))
            }
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(None),
            Err(error) => Err(err(error)),
        }
    }
    pub fn write_library(&self, data: &str) -> Result<()> {
        if data.len() > 1_048_576 {
            return Err("Library data exceeds the 1 MB limit".into());
        }
        serde_json::from_str::<Value>(data).map_err(err)?;
        let path = self.root.join("library.json");
        if path.exists() {
            fs::copy(&path, self.root.join("library.backup.json")).map_err(err)?;
        }
        atomic(&path, data.as_bytes())
    }
    pub fn delete(&mut self, id: &str) -> Result<()> {
        let dir = self.dir(id)?;
        if !dir.is_dir() {
            return Err("Project folder is already gone.".into());
        }
        let target = self.root.join(format!("{id}.deleted"));
        if target.exists() {
            return Err(format!(
                "A set-aside copy already exists at {}. Move it away first.",
                target.display()
            ));
        }
        fs::rename(&dir, &target).map_err(err)?;
        // A deleted project has no portable copies left to write.
        self.dirty.remove(id);
        Ok(())
    }
    /// Rebuilds the project from the header row and the entries table.
    pub fn read(&self, id: &str) -> Result<Project> {
        let p = self.read_stored(id)?;
        validate(&p)?;
        Ok(p)
    }
    /// OW-2: as `read`, but a project whose only faults are table grids (spans, widths, ragged rows) is returned, so
    /// the front end can keep it in a snapshot and repair it on opening. Any other fault refuses with today's message.
    /// The flag is true when a table fault was let through.
    fn read_tolerating_tables(&self, id: &str) -> Result<(Project, bool)> {
        let p = self.read_stored(id)?;
        match validate(&p) {
            Ok(()) => Ok((p, false)),
            Err(refusal) if validate_with(&p, true).is_err() => Err(refusal),
            Err(_) => Ok((p, true)),
        }
    }
    /// The stored project, unchecked: callers validate it.
    fn read_stored(&self, id: &str) -> Result<Project> {
        let db = self.connect(id, false)?;
        // One read transaction, so a concurrent save can't mix two revisions.
        let db = db.unchecked_transaction().map_err(err)?;
        let header = read_header(&db, id)?;
        let mut q = db.prepare("SELECT id,data FROM entries").map_err(err)?;
        let entries = q
            .query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))
            .map_err(err)?
            .map(|row| {
                let (id, data) = row.map_err(err)?;
                Ok((id, serde_json::from_str(&data).map_err(err)?))
            })
            .collect::<Result<_>>()?;
        Project::assemble(header, entries)
    }
    #[cfg(feature = "native-smoke")]
    pub fn sqlite_sync_settings(&self, id: &str) -> Result<Value> {
        let db = self.connect(id, false)?;
        let journal_mode: String = db
            .pragma_query_value(None, "journal_mode", |r| r.get(0))
            .map_err(err)?;
        let synchronous: i64 = db
            .pragma_query_value(None, "synchronous", |r| r.get(0))
            .map_err(err)?;
        #[cfg(target_os = "macos")]
        {
            let fullfsync: i64 = db
                .pragma_query_value(None, "fullfsync", |r| r.get(0))
                .map_err(err)?;
            let checkpoint_fullfsync: i64 = db
                .pragma_query_value(None, "checkpoint_fullfsync", |r| r.get(0))
                .map_err(err)?;
            Ok(serde_json::json!({
                "journalMode": journal_mode,
                "synchronous": synchronous,
                "fullfsync": fullfsync,
                "checkpointFullfsync": checkpoint_fullfsync,
            }))
        }
        #[cfg(not(target_os = "macos"))]
        {
            Ok(serde_json::json!({
                "journalMode": journal_mode,
                "synchronous": synchronous,
                "fullfsync": null,
                "checkpointFullfsync": null,
            }))
        }
    }
    /// The stored project after the checks an opening makes; the flag is true when a table fault was let through.
    fn read_checked(&self, id: &str) -> Result<(Project, bool, Connection)> {
        let (p, tolerated) = self.read_tolerating_tables(id)?;
        let db = self.connect(id, false)?;
        let integrity: String = db
            .query_row("PRAGMA quick_check", [], |r| r.get(0))
            .map_err(err)?;
        if integrity != "ok" {
            return Err(format!(
                "Database check failed: {integrity}. Previous backup was preserved."
            ));
        }
        Ok((p, tolerated, db))
    }
    /// A plain read: `load` without the previous-session backup and without queueing a mirror pass. None only when
    /// there is no such project; a folder whose database is gone or damaged is an error, as in `load`.
    pub fn read_project(&self, id: &str) -> Result<Option<Project>> {
        if !self.dir(id)?.try_exists().map_err(err)? {
            return Ok(None);
        }
        Ok(Some(self.read_checked(id)?.0))
    }
    pub fn load(&mut self, id: &str) -> Result<Project> {
        let (p, tolerated, db) = self.read_checked(id)?;
        // OW-2: a project with a table fault is not open yet (the front end keeps it in a snapshot, then repairs and
        // saves it, or refuses it): the last good session's backup stays, and the strict mirror pass is not queued.
        if tolerated {
            return Ok(p);
        }
        let backup = self.dir(id)?.join("previous-session.sqlite3");
        db.backup(rusqlite::DatabaseName::Main, &backup, None)
            .map_err(err)?;
        // A process can end after a committed save but before its mirror pass,
        // so a portable copy behind SQLite is queued for repair on open.
        if mirror_revision(&self.dir(id)?) != Some(p.revision) {
            self.dirty.insert(id.to_string());
        }
        Ok(p)
    }
    /// Saves a whole project; the frontend sends only changed entries via `save_changes`.
    #[cfg(test)]
    pub fn save(&mut self, project: &Project) -> Result<()> {
        validate(project)?;
        self.save_changes(&Change {
            header: project.header(),
            entries: project.entries.clone(),
            base_revision: None,
        })
    }
    pub fn save_changes(&mut self, change: &Change) -> Result<()> {
        self.commit(change, &[], false)
    }
    /// Commits images an edit is about to reference, before the edit itself.
    pub fn stage_assets(&mut self, project_id: &str, uploads: &[AssetUpload]) -> Result<Vec<assets::AssetMeta>> {
        let verified = uploads.iter().map(assets::verify).collect::<Result<Vec<_>>>()?;
        let mut db = self.connect(project_id, false)?;
        let tx = db
            .transaction_with_behavior(TransactionBehavior::Immediate)
            .map_err(err)?;
        insert_assets(&tx, &verified)?;
        tx.commit().map_err(err)?;
        // Staged bytes are durable here; no edit references them yet.
        #[cfg(feature = "native-smoke")]
        crate::smoke::checkpoint("post-asset-stage", 0)?;
        Ok(verified.into_iter().map(|a| a.meta).collect())
    }
    /// Creates a new project and its images in one transaction.
    pub fn create_project_with_assets(&mut self, change: &Change, uploads: &[AssetUpload]) -> Result<()> {
        let verified = uploads.iter().map(assets::verify).collect::<Result<Vec<_>>>()?;
        if self.dir(&change.header.id)?.join("project.sqlite3").is_file() {
            return Err("A project with this identity already exists; nothing was replaced.".into());
        }
        self.commit(change, &verified, true)
    }
    /// Brings a complete project in, in one transaction: a failure at any step, a full disk among them, leaves what
    /// was there. Versions keep their names and times.
    pub fn import_complete(&mut self, bundle: ImportBundle) -> Result<()> {
        self.import_complete_with(bundle, &|_| Ok(()))
    }
    /// `before_last_version` lets a test fail the very last write.
    fn import_complete_with(&mut self, bundle: ImportBundle, before_last_version: &dyn Fn(&Transaction) -> Result<()>) -> Result<()> {
        let ImportBundle { mode, change, versions, assets, allowed_missing } = bundle;
        // Everything that can be judged without a database is judged before one is opened or made.
        let h = &change.header;
        validate_header(h)?;
        let entries: HashMap<String, Entry> = change.entries.iter().map(|e| (e.id.clone(), e.clone())).collect();
        if change.entries.len() != h.entry_ids.len() {
            return Err("Project is missing sections or fragments; nothing was saved".into());
        }
        let project = Project::assemble(h.clone(), entries)?;
        validate(&project)?;
        let mut keys = HashSet::new();
        for v in &versions {
            // As a named version of this project would be read: a damaged table is kept as it was.
            validate_with(&v.project, true)?;
            if v.project.id != h.id || v.name.trim().is_empty() || Uuid::parse_str(&v.key).is_err() || !keys.insert(v.key.as_str()) {
                return Err("A saved version in this file is not valid, so nothing was imported.".into());
            }
        }
        let mut supplied = HashSet::new();
        if !assets.iter().all(|a| supplied.insert(a.id.as_str())) {
            return Err("This file names a picture or a PDF twice, so nothing was imported.".into());
        }
        let mut used = HashSet::new();
        let mut pictures = HashSet::new();
        for p in std::iter::once(&project).chain(versions.iter().map(|v| &v.project)) {
            used.extend(used_assets(p));
            for e in &p.entries {
                image_ids(&e.content, &mut pictures);
            }
        }
        // A picture can never be missing; a PDF or a saved page the source itself lacked may stay so.
        let allowed: HashSet<&str> = allowed_missing.iter().map(String::as_str).filter(|id| !pictures.contains(*id)).collect();
        let needed: Vec<&str> = used.iter().map(String::as_str).filter(|id| !supplied.contains(id) && !allowed.contains(id)).collect();
        let dir = self.dir(&h.id)?;
        let create = mode == ImportMode::Create;
        let already = "A project with this identity already exists; nothing was replaced.";
        if create {
            if dir.join("project.sqlite3").is_file() {
                return Err(already.into());
            }
            if !needed.is_empty() {
                return Err(lacking(needed));
            }
        }
        let made = create && !dir.exists();
        let written: Result<()> = (|| {
            let mut db = self.connect(&h.id, create)?;
            let tx = db.transaction_with_behavior(TransactionBehavior::Immediate).map_err(err)?;
            let old: Option<i64> = tx
                .query_row("SELECT revision FROM project WHERE id=?1", [&h.id], |r| r.get(0))
                .optional()
                .map_err(err)?;
            match mode {
                ImportMode::Create => {
                    if old.is_some() {
                        return Err(already.into());
                    }
                }
                ImportMode::Replace { expect_revision } => {
                    if old != Some(expect_revision) || h.revision != expect_revision + 1 {
                        return Err("This project changed while the file was being brought in. Nothing was replaced.".into());
                    }
                    let mut stored = tx.prepare("SELECT 1 FROM assets WHERE id=?1").map_err(err)?;
                    let mut absent = vec![];
                    for id in &needed {
                        if !stored.exists([id]).map_err(err)? {
                            absent.push(*id);
                        }
                    }
                    if !absent.is_empty() {
                        return Err(lacking(absent));
                    }
                    archive(&tx, expect_revision)?;
                }
            }
            insert_assets(&tx, &assets)?;
            for e in &project.entries {
                let data = serde_json::to_string(e).map_err(err)?;
                tx.execute("INSERT INTO entries (id,kind,data,blob) VALUES (?1,?2,?3,NULL) ON CONFLICT(id) DO UPDATE SET kind=excluded.kind,data=excluded.data,blob=NULL WHERE data<>excluded.data", params![e.id, e.kind, data]).map_err(err)?;
            }
            let stored: Vec<String> = {
                let mut q = tx.prepare("SELECT id FROM entries").map_err(err)?;
                let rows = q.query_map([], |r| r.get(0)).map_err(err)?;
                rows.collect::<std::result::Result<_, _>>().map_err(err)?
            };
            for id in stored.iter().filter(|id| !h.entry_ids.contains(id)) {
                tx.execute("DELETE FROM entries WHERE id=?1", [id]).map_err(err)?;
            }
            let now = chrono::Utc::now().timestamp();
            let header = serde_json::to_string(h).map_err(err)?;
            tx.execute("INSERT INTO project VALUES (?1,?2,?3,?4) ON CONFLICT(id) DO UPDATE SET revision=excluded.revision,saved_at=excluded.saved_at,data=excluded.data", params![h.id, h.revision, now, header]).map_err(err)?;
            prune(&tx, now)?;
            // A file lists its versions newest first, and a listing shows the last written first.
            for (at, v) in versions.iter().rev().enumerate() {
                if at + 1 == versions.len() {
                    before_last_version(&tx)?;
                }
                let data = serde_json::to_string(&v.project).map_err(err)?;
                tx.execute("INSERT INTO snapshots VALUES (?1,?2,?3,?4)", params![v.key, v.name, v.created_at, data]).map_err(err)?;
            }
            tx.commit().map_err(err)
        })();
        // A refused new project leaves nothing behind: only the folder this call made, and nothing was committed.
        if written.is_err() && made {
            let _ = fs::remove_dir_all(&dir);
        }
        written?;
        // The rows are the truth. The loose copy of each version beside them is a convenience: failing to write one
        // does not undo an import that has happened.
        let loose = dir.join("snapshots");
        if fs::create_dir_all(&loose).is_ok() {
            for v in &versions {
                if let Ok(data) = serde_json::to_vec(&v.project) {
                    let _ = atomic(&loose.join(format!("{}.json", v.key)), &data);
                }
            }
        }
        self.dirty.insert(h.id.clone());
        Ok(())
    }
    /// Writes each referenced image once as attachments/<id>.<ext>; files are immutable.
    fn write_attachments(&self, id: &str, dir: &Path, project: &Project) -> Result<()> {
        let mut referenced = HashSet::new();
        for e in &project.entries {
            image_ids(&e.content, &mut referenced);
        }
        let pdfs = pdf_ids(&project.extra);
        if referenced.is_empty() && pdfs.is_empty() {
            return Ok(());
        }
        let db = self.connect(id, false)?;
        // A source PDF may be missing from an old or imported project: skip it instead of failing the pass.
        for asset_id in pdfs.difference(&referenced) {
            let row: Option<(String, i64, Vec<u8>)> = db
                .query_row(
                    "SELECT mime,byte_length,data FROM assets WHERE id=?1",
                    [asset_id],
                    |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
                )
                .optional()
                .map_err(err)?;
            let Some((mime, length, bytes)) = row else { continue };
            let path = dir
                .join("attachments")
                .join(format!("{asset_id}.{}", assets::extension(&mime)));
            if fs::metadata(&path).is_ok_and(|m| m.len() == length as u64) {
                continue;
            }
            atomic(&path, &bytes)?;
        }
        for asset_id in referenced {
            let (mime, length, bytes): (String, i64, Vec<u8>) = db
                .query_row(
                    "SELECT mime,byte_length,data FROM assets WHERE id=?1",
                    [&asset_id],
                    |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
                )
                .map_err(err)?;
            let path = dir
                .join("attachments")
                .join(format!("{asset_id}.{}", assets::extension(&mime)));
            if fs::metadata(&path).is_ok_and(|m| m.len() == length as u64) {
                continue;
            }
            atomic(&path, &bytes)?;
        }
        Ok(())
    }
    pub fn read_asset(&self, project_id: &str, asset_id: &str) -> Result<Vec<u8>> {
        if !assets::is_asset_id(asset_id) {
            return Err("Invalid image identifier".into());
        }
        self.connect(project_id, false)?
            .query_row("SELECT data FROM assets WHERE id=?1", [asset_id], |r| r.get(0))
            .optional()
            .map_err(err)?
            .ok_or_else(|| "This image is not stored in the project.".to_string())
    }
    fn commit(&mut self, change: &Change, new_assets: &[Asset], create_only: bool) -> Result<()> {
        let h = &change.header;
        validate_header(h)?;
        #[cfg(feature = "native-smoke")]
        let drop_metadata = crate::smoke::take_fault(crate::smoke::Fault::DropMetadata);
        #[cfg(not(feature = "native-smoke"))]
        let drop_metadata = false;
        let ids: HashSet<&str> = h.entry_ids.iter().map(String::as_str).collect();
        let sent = change
            .entries
            .iter()
            .map(|e| {
                if !ids.contains(e.id.as_str()) {
                    return Err("Invalid entry; nothing was saved".to_string());
                }
                validate_entry(e)?;
                let data = if drop_metadata {
                    let mut entry = e.clone();
                    entry.extra.clear();
                    serde_json::to_string(&entry).map_err(err)?
                } else {
                    serde_json::to_string(e).map_err(err)?
                };
                Ok((e, data))
            })
            .collect::<Result<Vec<_>>>()?;
        let header = if drop_metadata {
            let mut header = h.clone();
            header.extra.clear();
            serde_json::to_string(&header).map_err(err)?
        } else {
            serde_json::to_string(h).map_err(err)?
        };
        // Don't leave an empty database behind for a new project that can't be saved.
        if sent.len() != ids.len() && !self.dir(&h.id)?.join("project.sqlite3").is_file() {
            return Err("Project is missing sections or fragments; nothing was saved".into());
        }
        if create_only {
            // Everything the transaction below would refuse is checked here, before connect() makes
            // the folder and the database, so a refused new project leaves nothing on disk.
            let supplied: HashSet<&str> = new_assets.iter().map(|a| a.id.as_str()).collect();
            let mut referenced = HashSet::new();
            let mut present = HashSet::new();
            let mut sections = HashSet::new();
            for (e, _) in &sent {
                image_ids(&e.content, &mut referenced);
                present.insert(e.id.as_str());
                if e.kind == "section" {
                    sections.insert(e.id.as_str());
                }
            }
            if referenced.iter().any(|id| !supplied.contains(id.as_str())) {
                return Err("An image in this edit is missing from the project's storage; nothing was saved. Your recovery journal has been kept.".into());
            }
            if present.len() != ids.len() {
                return Err("Project is missing sections or fragments; nothing was saved".into());
            }
            let order: HashSet<_> = h.order.iter().map(String::as_str).collect();
            if order.len() != h.order.len() || order != sections {
                return Err("Section order is inconsistent; nothing was saved".into());
            }
        }
        let mut db = self.connect(&h.id, true)?;
        let tx = db
            .transaction_with_behavior(TransactionBehavior::Immediate)
            .map_err(err)?;
        let old: Option<(i64, String)> = tx
            .query_row(
                "SELECT revision,data FROM project WHERE id=?1",
                [&h.id],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .optional()
            .map_err(err)?;
        let conflict = || {
            Err("A newer revision is already on disk. Your recovery journal has been kept.".into())
        };
        let stale_base = || {
            Err("The saved project is older than this editor expected. Retry to save every section.".into())
        };
        if create_only && old.is_some() {
            return Err("A project with this identity already exists; nothing was replaced.".into());
        }
        match (&old, change.base_revision) {
            (None, Some(_)) => return stale_base(),
            (Some((revision, _)), Some(base)) if *revision < base => return stale_base(),
            (Some((revision, _)), _) if h.revision < *revision => return conflict(),
            (Some((revision, previous)), _) if h.revision == *revision => {
                // A retry of a commit that already landed is a no-op, but still repairs mirrors.
                for (e, data) in &sent {
                    let stored: Option<String> = tx
                        .query_row("SELECT data FROM entries WHERE id=?1", [&e.id], |r| {
                            r.get(0)
                        })
                        .optional()
                        .map_err(err)?;
                    if stored.as_ref() != Some(data) {
                        return conflict();
                    }
                }
                if previous != &header {
                    return conflict();
                }
                self.dirty.insert(h.id.clone());
                return Ok(());
            }
            (Some((revision, _)), _) => archive(&tx, *revision)?,
            (None, None) => {}
        }
        insert_assets(&tx, new_assets)?;
        let mut referenced = HashSet::new();
        for (e, _) in &sent {
            image_ids(&e.content, &mut referenced);
        }
        for id in &referenced {
            let stored: Option<i64> = tx
                .query_row("SELECT 1 FROM assets WHERE id=?1", [id], |r| r.get(0))
                .optional()
                .map_err(err)?;
            if stored.is_none() {
                return Err("An image in this edit is missing from the project's storage; nothing was saved. Your recovery journal has been kept.".into());
            }
        }
        for (e, data) in &sent {
            tx.execute("INSERT INTO entries (id,kind,data,blob) VALUES (?1,?2,?3,NULL) ON CONFLICT(id) DO UPDATE SET kind=excluded.kind,data=excluded.data,blob=NULL WHERE data<>excluded.data", params![e.id, e.kind, data]).map_err(err)?;
        }
        let stored: Vec<(String, String)> = {
            let mut q = tx.prepare("SELECT id,kind FROM entries").map_err(err)?;
            let rows = q
                .query_map([], |r| Ok((r.get(0)?, r.get(1)?)))
                .map_err(err)?;
            rows.collect::<std::result::Result<_, _>>().map_err(err)?
        };
        let mut present = 0;
        let mut sections = HashSet::new();
        for (id, kind) in &stored {
            if !ids.contains(id.as_str()) {
                tx.execute("DELETE FROM entries WHERE id=?1", [id])
                    .map_err(err)?;
            } else {
                present += 1;
                if kind == "section" {
                    sections.insert(id.as_str());
                }
            }
        }
        if present != ids.len() {
            return Err("Project is missing sections or fragments; nothing was saved".into());
        }
        let order: HashSet<_> = h.order.iter().map(String::as_str).collect();
        if order.len() != h.order.len() || order != sections {
            return Err("Section order is inconsistent; nothing was saved".into());
        }
        let now = chrono::Utc::now().timestamp();
        tx.execute("INSERT INTO project VALUES (?1,?2,?3,?4) ON CONFLICT(id) DO UPDATE SET revision=excluded.revision,saved_at=excluded.saved_at,data=excluded.data", params![h.id, h.revision, now, header]).map_err(err)?;
        prune(&tx, now)?;
        #[cfg(feature = "native-smoke")]
        crate::smoke::checkpoint("pre-commit", h.revision)?;
        #[cfg(feature = "native-smoke")]
        let injected_sql_error = if crate::smoke::take_fault(crate::smoke::Fault::SqlRollback) {
            Some("injected SQL failure after staged writes")
        } else if crate::smoke::take_fault(crate::smoke::Fault::SqlDiskFull) {
            Some("injected SQLite disk-full failure after staged writes")
        } else if crate::smoke::take_fault(crate::smoke::Fault::SqlPermissionDenied) {
            Some("injected SQLite permission failure after staged writes")
        } else {
            None
        };
        #[cfg(feature = "native-smoke")]
        if let Some(message) = injected_sql_error {
            // Returning before commit drops the transaction and rolls back the
            // staged history, entry, and project-row changes as one unit.
            return Err(message.into());
        }
        #[cfg(feature = "native-smoke")]
        if crate::smoke::take_fault(crate::smoke::Fault::PrematureSqlAck) {
            // Negative control: simulate a success response while the transaction
            // is still uncommitted. Dropping `tx` rolls it back; the native checker
            // must reject the reported acknowledgement.
            return Ok(());
        }
        tx.commit().map_err(err)?;
        #[cfg(feature = "native-smoke")]
        crate::smoke::checkpoint("post-commit-pre-mirror", h.revision)?;
        self.dirty.insert(h.id.clone());
        Ok(())
    }
    pub fn snapshot(&self, id: &str, name: &str) -> Result<String> {
        if name.trim().is_empty() {
            return Err("Give this snapshot a name.".into());
        }
        #[cfg(feature = "native-smoke")]
        if (name.starts_with("Before restoring ") || name == "Before updating research sources")
            && crate::smoke::take_fault(crate::smoke::Fault::SkipSafetySnapshot)
        {
            return Ok(Uuid::new_v4().to_string());
        }
        let (p, _) = self.read_tolerating_tables(id)?;
        let db = self.connect(id, false)?;
        let key = Uuid::new_v4().to_string();
        let data = serde_json::to_string(&p).map_err(err)?;
        db.execute(
            "INSERT INTO snapshots VALUES (?1,?2,?3,?4)",
            params![key, name, chrono::Utc::now().to_rfc3339(), data],
        )
        .map_err(err)?;
        let dir = self.dir(id)?.join("snapshots");
        fs::create_dir_all(&dir).map_err(err)?;
        atomic(&dir.join(format!("{key}.json")), data.as_bytes())?;
        // The safety copy is complete and durable here; the merge or restore it protects has not started.
        #[cfg(feature = "native-smoke")]
        {
            if name == "Before updating research sources" {
                crate::smoke::checkpoint("post-merge-safety-snapshot", p.revision)?;
            } else if name.starts_with("Before restoring ") {
                crate::smoke::checkpoint("post-restore-safety-snapshot", p.revision)?;
            }
        }
        Ok(key)
    }
    pub fn versions(&self, id: &str, history: bool) -> Result<Vec<Version>> {
        let db = self.connect(id, false)?;
        if history {
            let mut q = db
                .prepare("SELECT revision,saved_at FROM history ORDER BY revision DESC")
                .map_err(err)?;
            let rows = q
                .query_map([], |r| {
                    let saved_at: i64 = r.get(1)?;
                    Ok(Version {
                        id: r.get::<_, i64>(0)?.to_string(),
                        name: "Automatic recovery".into(),
                        created_at: chrono::DateTime::from_timestamp(saved_at, 0)
                            .unwrap_or_default()
                            .to_rfc3339(),
                    })
                })
                .map_err(err)?;
            return rows.collect::<std::result::Result<_, _>>().map_err(err);
        }
        let mut q = db
            .prepare("SELECT id,name,created_at FROM snapshots ORDER BY rowid DESC")
            .map_err(err)?;
        let rows = q
            .query_map([], |r| {
                Ok(Version {
                    id: r.get(0)?,
                    name: r.get(1)?,
                    created_at: r.get(2)?,
                })
            })
            .map_err(err)?;
        rows.collect::<std::result::Result<_, _>>().map_err(err)
    }
    pub fn version(&self, id: &str, key: &str, history: bool) -> Result<Project> {
        let db = self.connect(id, false)?;
        if !history {
            let data: String = db
                .query_row("SELECT data FROM snapshots WHERE id=?1", [key], |r| {
                    r.get(0)
                })
                .map_err(err)?;
            return serde_json::from_str(&data).map_err(err);
        }
        let revision: i64 = key.parse().map_err(err)?;
        let header: String = db
            .query_row(
                "SELECT header FROM history WHERE revision=?1",
                [revision],
                |r| r.get(0),
            )
            .map_err(err)?;
        let mut q = db
            .prepare("SELECT h.entry_id,b.data FROM history_entries h JOIN history_blobs b ON b.id=h.blob WHERE h.revision=?1")
            .map_err(err)?;
        let entries = q
            .query_map([revision], |r| {
                Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?))
            })
            .map_err(err)?
            .map(|row| {
                let (id, data) = row.map_err(err)?;
                Ok((id, serde_json::from_str(&data).map_err(err)?))
            })
            .collect::<Result<_>>()?;
        Project::assemble(serde_json::from_str(&header).map_err(err)?, entries)
    }
}
/// Words and sections in the manuscript (entries of kind "section" named by the header).
/// None when the entries cannot be read: the project still lists, just without counts.
fn manuscript_counts(db: &Connection, h: &Header) -> Option<(u64, u64)> {
    let ids: HashSet<&str> = h.entry_ids.iter().map(String::as_str).collect();
    let mut q = db
        .prepare("SELECT id,data FROM entries WHERE kind='section'")
        .ok()?;
    let rows = q
        .query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))
        .ok()?;
    let (mut words, mut sections) = (0, 0);
    for row in rows {
        let (id, data) = row.ok()?;
        if !ids.contains(id.as_str()) {
            continue;
        }
        let entry: Value = serde_json::from_str(&data).ok()?;
        sections += 1;
        words += js_word_count(entry.get("text").and_then(Value::as_str).unwrap_or(""));
    }
    Some((words, sections))
}
/// The same rule as `words()` in src/model.ts: runs of JavaScript whitespace separate words.
fn js_word_count(text: &str) -> u64 {
    let is_space = |c: char| {
        matches!(c, '\t' | '\n' | '\u{b}' | '\u{c}' | '\r' | ' ' | '\u{a0}' | '\u{1680}'
            | '\u{2000}'..='\u{200a}' | '\u{2028}' | '\u{2029}' | '\u{202f}' | '\u{205f}' | '\u{3000}' | '\u{feff}')
    };
    text.split(is_space).filter(|w| !w.is_empty()).count() as u64
}
fn read_header(db: &Connection, id: &str) -> Result<Header> {
    let data: String = db
        .query_row("SELECT data FROM project WHERE id=?1", [id], |r| r.get(0))
        .map_err(err)?;
    serde_json::from_str(&data).map_err(err)
}
/// Copies the current state (header and entry versions) into history before it is replaced.
/// Each entry version is stored once and shared by every history row that contains it.
fn archive(tx: &Transaction, revision: i64) -> Result<()> {
    let unarchived: Vec<(String, String)> = {
        let mut q = tx
            .prepare("SELECT id,data FROM entries WHERE blob IS NULL")
            .map_err(err)?;
        let rows = q
            .query_map([], |r| Ok((r.get(0)?, r.get(1)?)))
            .map_err(err)?;
        rows.collect::<std::result::Result<_, _>>().map_err(err)?
    };
    for (id, data) in unarchived {
        tx.execute(
            "INSERT INTO history_blobs (entry_id,data) VALUES (?1,?2)",
            params![id, data],
        )
        .map_err(err)?;
        tx.execute(
            "UPDATE entries SET blob=?1 WHERE id=?2",
            params![tx.last_insert_rowid(), id],
        )
        .map_err(err)?;
    }
    let added = tx
        .execute(
            "INSERT OR IGNORE INTO history (revision,saved_at,header) SELECT revision,saved_at,data FROM project",
            [],
        )
        .map_err(err)?;
    if added > 0 {
        tx.execute(
            "INSERT INTO history_entries SELECT ?1,id,blob FROM entries",
            [revision],
        )
        .map_err(err)?;
    }
    Ok(())
}
/// Which history revisions to keep. `rows` are (revision, saved_at unix seconds).
/// Every save from the last 10 minutes; the newest save per 5-minute window for the
/// last day; the newest per hour beyond that; at most HISTORY_CAP rows, newest first.
/// Windows are aligned to the clock, so a kept row stays kept until it ages a tier.
pub(crate) fn retained(rows: &[(i64, i64)], now: i64) -> HashSet<i64> {
    let mut rows = rows.to_vec();
    rows.sort_by(|a, b| b.0.cmp(&a.0));
    let mut windows = HashSet::new();
    let mut keep = HashSet::new();
    for (revision, saved_at) in rows {
        let age = now - saved_at;
        let window = if age <= 10 * 60 {
            None
        } else if age <= 24 * 60 * 60 {
            Some((300, saved_at.div_euclid(300)))
        } else {
            Some((3600, saved_at.div_euclid(3600)))
        };
        if window.is_none_or(|w| windows.insert(w)) {
            keep.insert(revision);
            if keep.len() == HISTORY_CAP {
                break;
            }
        }
    }
    keep
}
fn prune(tx: &Transaction, now: i64) -> Result<()> {
    let rows: Vec<(i64, i64)> = {
        let mut q = tx
            .prepare("SELECT revision,saved_at FROM history")
            .map_err(err)?;
        let rows = q
            .query_map([], |r| Ok((r.get(0)?, r.get(1)?)))
            .map_err(err)?;
        rows.collect::<std::result::Result<_, _>>().map_err(err)?
    };
    let keep = retained(&rows, now);
    let mut freed: Vec<i64> = vec![];
    for (revision, _) in rows.iter().filter(|(r, _)| !keep.contains(r)) {
        let mut q = tx
            .prepare_cached("SELECT blob FROM history_entries WHERE revision=?1")
            .map_err(err)?;
        let blobs = q.query_map([revision], |r| r.get(0)).map_err(err)?;
        for blob in blobs {
            freed.push(blob.map_err(err)?);
        }
        tx.execute("DELETE FROM history_entries WHERE revision=?1", [revision])
            .map_err(err)?;
        tx.execute("DELETE FROM history WHERE revision=?1", [revision])
            .map_err(err)?;
    }
    freed.sort_unstable();
    freed.dedup();
    for blob in freed {
        tx.execute("DELETE FROM history_blobs WHERE id=?1 AND NOT EXISTS (SELECT 1 FROM history_entries WHERE blob=?1) AND NOT EXISTS (SELECT 1 FROM entries WHERE blob=?1)", [blob]).map_err(err)?;
    }
    Ok(())
}
/// Version 1 kept the whole project as one JSON blob per save and full copies in history.
/// Rebuild entries from that blob (the v1 entries table was never read) and split history
/// into shared per-entry versions.
fn migrate_v1(db: &mut Connection) -> Result<()> {
    let tx = db
        .transaction_with_behavior(TransactionBehavior::Immediate)
        .map_err(err)?;
    let version: i64 = tx
        .pragma_query_value(None, "user_version", |r| r.get(0))
        .map_err(err)?;
    if version != 1 {
        return Ok(());
    }
    let read = |sql: &str| -> Result<Vec<(i64, String, String)>> {
        let mut q = tx.prepare(sql).map_err(err)?;
        let rows = q
            .query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))
            .map_err(err)?;
        rows.collect::<std::result::Result<_, _>>().map_err(err)
    };
    let projects = read("SELECT revision,'',data FROM project")?;
    let history = read("SELECT revision,created_at,data FROM history")?;
    tx.execute_batch(&format!(
        "DROP TABLE project; DROP TABLE entries; DROP TABLE history; {TABLES}"
    ))
    .map_err(err)?;
    let now = chrono::Utc::now().timestamp();
    for (_, _, data) in projects {
        let p: Project = serde_json::from_str(&data).map_err(err)?;
        for e in &p.entries {
            tx.execute(
                "INSERT INTO entries (id,kind,data) VALUES (?1,?2,?3)",
                params![e.id, e.kind, serde_json::to_string(e).map_err(err)?],
            )
            .map_err(err)?;
        }
        tx.execute(
            "INSERT INTO project VALUES (?1,?2,?3,?4)",
            params![
                p.id,
                p.revision,
                now,
                serde_json::to_string(&p.header()).map_err(err)?
            ],
        )
        .map_err(err)?;
    }
    let mut blobs: HashMap<String, i64> = HashMap::new();
    for (revision, created_at, data) in history {
        let p: Project = serde_json::from_str(&data).map_err(err)?;
        let saved_at = chrono::DateTime::parse_from_rfc3339(&created_at)
            .map(|t| t.timestamp())
            .or_else(|_| {
                chrono::NaiveDate::parse_from_str(&created_at, "%Y-%m-%d").map(|d| {
                    d.and_hms_opt(0, 0, 0)
                        .unwrap_or_default()
                        .and_utc()
                        .timestamp()
                })
            })
            .unwrap_or(0);
        tx.execute(
            "INSERT INTO history VALUES (?1,?2,?3)",
            params![
                revision,
                saved_at,
                serde_json::to_string(&p.header()).map_err(err)?
            ],
        )
        .map_err(err)?;
        for e in &p.entries {
            let data = serde_json::to_string(e).map_err(err)?;
            let blob = match blobs.get(&data) {
                Some(blob) => *blob,
                None => {
                    tx.execute(
                        "INSERT INTO history_blobs (entry_id,data) VALUES (?1,?2)",
                        params![e.id, data],
                    )
                    .map_err(err)?;
                    let blob = tx.last_insert_rowid();
                    blobs.insert(data, blob);
                    blob
                }
            };
            tx.execute(
                "INSERT INTO history_entries VALUES (?1,?2,?3)",
                params![revision, e.id, blob],
            )
            .map_err(err)?;
        }
    }
    tx.pragma_update(None, "user_version", 2).map_err(err)?;
    tx.commit().map_err(err)
}
/// Adds the image table. A read-only copy of the version 2 database is kept first.
fn migrate_v2(db: &mut Connection, dir: &Path) -> Result<()> {
    let mut backup = dir.join("before-images.sqlite3");
    if backup.exists() {
        backup = dir.join(format!("before-images-{}.sqlite3", Uuid::new_v4()));
    }
    db.backup(rusqlite::DatabaseName::Main, &backup, None)
        .map_err(err)?;
    let tx = db
        .transaction_with_behavior(TransactionBehavior::Immediate)
        .map_err(err)?;
    let version: i64 = tx
        .pragma_query_value(None, "user_version", |r| r.get(0))
        .map_err(err)?;
    if version != 2 {
        return Ok(());
    }
    tx.execute_batch(ASSETS).map_err(err)?;
    tx.pragma_update(None, "user_version", SCHEMA_VERSION)
        .map_err(err)?;
    tx.commit().map_err(err)
}
/// Writes project.json and the text copies for every project saved since the last pass
/// (or only `only`). `writing` keeps passes in order so an older copy never lands last.
/// Failed projects stay pending, so the next pass or an explicit flush retries them.
pub fn sync_mirrors(
    store: &Mutex<Store>,
    writing: &Mutex<()>,
    only: Option<&str>,
) -> Vec<(String, Result<()>)> {
    sync_mirrors_mode(store, writing, only, false)
}

#[cfg(feature = "native-smoke")]
pub fn sync_mirrors_for_close(
    store: &Mutex<Store>,
    writing: &Mutex<()>,
) -> Vec<(String, Result<()>)> {
    sync_mirrors_mode(store, writing, None, true)
}

fn sync_mirrors_mode(
    store: &Mutex<Store>,
    writing: &Mutex<()>,
    only: Option<&str>,
    closing: bool,
) -> Vec<(String, Result<()>)> {
    let writing = writing.lock().unwrap_or_else(|e| e.into_inner());
    sync_mirrors_locked(store, &writing, only, closing)
}

/// A mirror pass for a caller that holds the mirror lock and keeps it, so that it can read the
/// files just written before another pass replaces them. The store lock is only ever taken after it.
pub(crate) fn sync_mirrors_locked(
    store: &Mutex<Store>,
    _writing: &std::sync::MutexGuard<'_, ()>,
    only: Option<&str>,
    closing: bool,
) -> Vec<(String, Result<()>)> {
    #[cfg(feature = "native-smoke")]
    let explicit_flush = only.is_some();
    let (reader, ids) = {
        let mut s = store.lock().unwrap_or_else(|e| e.into_inner());
        let ids: Vec<String> = s
            .dirty
            .iter()
            .filter(|id| only.is_none_or(|o| o == id.as_str()))
            .cloned()
            .collect();
        for id in &ids {
            s.dirty.remove(id);
        }
        (s.reader(), ids)
    };
    // Reading and writing happen outside the store lock, so saves never wait on a pass.
    // A save that lands meanwhile marks its project dirty again for the next pass.
    let results: Vec<(String, Result<()>)> = ids
        .into_iter()
        // Deleted while queued: nothing to copy, and quit must not wait on it.
        .filter(|id| reader.dir(id).is_ok_and(|d| d.is_dir()))
        .map(|id| {
            #[cfg(feature = "native-smoke")]
            if explicit_flush && crate::smoke::take_fault(crate::smoke::Fault::MirrorWrite) {
                return (
                    id,
                    Err("Database saved, but portable copy failed: injected mirror write failure. Retry to repair it.".into()),
                );
            }
            let r = reader
                .dir(&id)
                .and_then(|dir| {
                    let project = reader.read(&id)?;
                    // Image files land before the project.json that references them.
                    reader.write_attachments(&id, &dir, &project)?;
                    write_mirrors(&dir, &project, closing)
                })
                .map_err(|e| {
                    format!("Database saved, but portable copy failed: {e}. Retry to repair it.")
                });
            (id, r)
        })
        .collect();
    let failed: Vec<&String> = results
        .iter()
        .filter(|(id, r)| r.is_err() && reader.dir(id).is_ok_and(|d| d.is_dir()))
        .map(|(id, _)| id)
        .collect();
    if !failed.is_empty() {
        let mut s = store.lock().unwrap_or_else(|e| e.into_inner());
        s.dirty.extend(failed.into_iter().cloned());
    }
    results
}
fn insert_assets(tx: &Transaction, list: &[Asset]) -> Result<()> {
    let now = chrono::Utc::now().timestamp();
    for a in list {
        tx.execute(
            "INSERT OR IGNORE INTO assets (id,mime,byte_length,width,height,data,created_at) VALUES (?1,?2,?3,?4,?5,?6,?7)",
            params![a.id, a.meta.mime, a.meta.byte_length as i64, a.meta.width, a.meta.height, a.bytes, now],
        )
        .map_err(err)?;
    }
    Ok(())
}
/// Collects the asset ids of every image node below `node`.
fn image_ids(node: &Value, out: &mut HashSet<String>) {
    if node.get("type").and_then(Value::as_str) == Some("image") {
        if let Some(id) = node.pointer("/attrs/assetId").and_then(Value::as_str) {
            out.insert(id.to_string());
        }
    }
    for child in node.get("content").and_then(Value::as_array).into_iter().flatten() {
        image_ids(child, out);
    }
}
/// Asset ids of the PDFs attached to research sources (`research.sources[*].pdf.assetId`),
/// of standalone research PDFs (`research.pdfs[*].assetId`) and of saved page copies
/// (`research.sources[*].snapshot.assetId`).
fn pdf_ids(extra: &serde_json::Map<String, Value>) -> HashSet<String> {
    let research = extra.get("research");
    let listed = |key: &str, pointer: &'static str| {
        research
            .and_then(|r| r.get(key))
            .and_then(Value::as_array)
            .into_iter()
            .flatten()
            .filter_map(move |s| s.pointer(pointer).and_then(Value::as_str))
            .filter(|id| assets::is_asset_id(id))
            .map(str::to_string)
            .collect::<Vec<_>>()
    };
    listed("sources", "/pdf/assetId")
        .into_iter()
        .chain(listed("sources", "/snapshot/assetId"))
        .chain(listed("pdfs", "/assetId"))
        .collect()
}
/// Every file a project names: each picture, and each source PDF, saved page and loose PDF. It is what a copy of
/// the project must carry, never what may be deleted (history can still use a file this does not name). The
/// TypeScript twin is `projectAssetRefs` in src/assets/refs.ts.
#[cfg_attr(not(test), allow(dead_code))]
pub fn used_assets(p: &Project) -> HashSet<String> {
    let mut used = pdf_ids(&p.extra);
    for e in &p.entries {
        image_ids(&e.content, &mut used);
    }
    used
}
/// The revision recorded in a project's portable project.json, if it is readable.
fn mirror_revision(dir: &Path) -> Option<i64> {
    #[derive(Deserialize)]
    struct Revision {
        revision: i64,
    }
    let bytes = fs::read(dir.join("project.json")).ok()?;
    serde_json::from_slice::<Revision>(&bytes).ok().map(|r| r.revision)
}
fn write_mirrors(dir: &Path, p: &Project, closing: bool) -> Result<()> {
    #[cfg(feature = "native-smoke")]
    if closing && crate::smoke::take_fault(crate::smoke::Fault::CloseFlush) {
        return Err("injected close flush failure".into());
    }
    #[cfg(not(feature = "native-smoke"))]
    let _ = closing;
    atomic(
        &dir.join("project.json"),
        &serde_json::to_vec_pretty(p).map_err(err)?,
    )?;
    let manuscript = p
        .order
        .iter()
        .filter_map(|id| p.entries.iter().find(|e| &e.id == id))
        .map(|e| format!("{}\n\n{}\n", e.title, e.text))
        .collect::<Vec<_>>()
        .join("\n\n");
    let fragments = p
        .entries
        .iter()
        .filter(|e| e.kind == "fragment")
        .map(|e| format!("{}\n\n{}\n", e.title, e.text))
        .collect::<Vec<_>>()
        .join("\n\n");
    atomic(&dir.join("manuscript.txt"), manuscript.as_bytes())?;
    atomic(&dir.join("fragments.txt"), fragments.as_bytes())?;
    #[cfg(feature = "native-smoke")]
    crate::smoke::checkpoint("post-mirror", p.revision)?;
    Ok(())
}
pub fn validate(p: &Project) -> Result<()> {
    validate_with(p, false)
}
/// `tolerate_tables` (OW-2, opening and snapshots only) skips the table cell span, width and grid rules.
fn validate_with(p: &Project, tolerate_tables: bool) -> Result<()> {
    validate_header(&p.header())?;
    let mut sections = HashSet::new();
    for e in &p.entries {
        validate_entry_with(e, tolerate_tables)?;
        if e.kind == "section" {
            sections.insert(&e.id);
        }
    }
    let order: HashSet<_> = p.order.iter().collect();
    if order.len() != p.order.len() || order != sections {
        return Err("Section order is inconsistent; nothing was saved".into());
    }
    Ok(())
}
fn validate_header(h: &Header) -> Result<()> {
    Uuid::parse_str(&h.id).map_err(err)?;
    if h.title.trim().is_empty() || h.revision < 1 {
        return Err("Invalid project title or revision".into());
    }
    let mut ids = HashSet::new();
    for id in &h.entry_ids {
        Uuid::parse_str(id).map_err(err)?;
        if !ids.insert(id) {
            return Err("Invalid entry; nothing was saved".into());
        }
    }
    Ok(())
}
fn validate_entry(e: &Entry) -> Result<()> {
    validate_entry_with(e, false)
}
fn validate_entry_with(e: &Entry, tolerate_tables: bool) -> Result<()> {
    Uuid::parse_str(&e.id).map_err(err)?;
    if !["section", "fragment"].contains(&e.kind.as_str())
        || e.title.trim().is_empty()
        || e.content.get("type").and_then(Value::as_str) != Some("doc")
        || !e.content.get("content").is_some_and(Value::is_array)
    {
        return Err("Invalid entry; nothing was saved".into());
    }
    validate_node_in_context(&e.content, 0, false, tolerate_tables)
}
#[cfg(test)]
fn validate_node(node: &Value, depth: usize) -> Result<()> {
    validate_node_in_context(node, depth, false, false)
}
fn validate_node_in_context(node: &Value, depth: usize, inside_table: bool, tolerate_tables: bool) -> Result<()> {
    if depth > 100 {
        return Err("Rich text nesting is too deep".into());
    }
    let kind = node
        .get("type")
        .and_then(Value::as_str)
        .ok_or("Missing rich text node type")?;
    if kind == "table" && inside_table {
        return Err("Tables cannot be nested".into());
    }
    let inline = ["text", "hardBreak", "footnoteReference"];
    let blocks = [
        "paragraph",
        "heading",
        "blockquote",
        "bulletList",
        "orderedList",
        "codeBlock",
        "horizontalRule",
        "pageBreak",
        "image",
        "table",
    ];
    let structural = ["doc", "listItem", "tableRow", "tableCell", "tableHeader"];
    if !structural.contains(&kind) && !inline.contains(&kind) && !blocks.contains(&kind) {
        return Err(format!("Unsupported rich text node: {kind}"));
    }
    if kind == "text"
        && node
            .get("text")
            .and_then(Value::as_str)
            .is_none_or(str::is_empty)
    {
        return Err("Invalid text node".into());
    }
    if let Some(marks) = node.get("marks") {
        for mark in marks.as_array().ok_or("Invalid text marks")? {
            if !["bold", "italic", "underline", "strike", "code", "link", "textFormat", "superscript", "subscript"]
                .contains(&mark.get("type").and_then(Value::as_str).unwrap_or(""))
            {
                return Err("Unsupported text formatting".into());
            }
        }
    }
    let children = match node.get("content") {
        Some(value) => value.as_array().ok_or("Invalid node content")?.as_slice(),
        None => &[],
    };
    if ["doc", "listItem", "bulletList", "orderedList", "blockquote", "table", "tableRow", "tableCell", "tableHeader"]
        .contains(&kind)
        && children.is_empty()
    {
        return Err("Empty structural node".into());
    }
    if kind == "image" {
        let attrs = node.get("attrs");
        let id_ok = attrs
            .and_then(|a| a.get("assetId"))
            .and_then(Value::as_str)
            .is_some_and(assets::is_asset_id);
        let text_ok = ["alt", "title", "caption"].iter().all(|key| {
            attrs
                .and_then(|a| a.get(*key))
                .is_none_or(|v| v.is_null() || v.is_string())
        });
        if !id_ok || !text_ok || !children.is_empty() {
            return Err("Invalid image".into());
        }
    }
    if ["tableCell", "tableHeader"].contains(&kind) && !tolerate_tables {
        let span = |key: &str| match node.pointer(&format!("/attrs/{key}")) {
            None | Some(Value::Null) => Some(1),
            Some(v) => v.as_i64().filter(|n| (1..=50).contains(n)),
        };
        if span("colspan").is_none() || span("rowspan").is_none() {
            return Err("Table cell span must be a whole number from 1 to 50".into());
        }
        let width_ok = match node.pointer("/attrs/colwidth") {
            None | Some(Value::Null) => true,
            Some(Value::Array(w)) => w.len() <= 50 && w.iter().all(|n| n.as_f64().is_some_and(|n| (0.0..=100_000.0).contains(&n))),
            Some(_) => false,
        };
        if !width_ok {
            return Err("Invalid table column width".into());
        }
    }
    if kind == "table" && !tolerate_tables {
        // Lay the cells on a grid the way the editor does: a merged cell fills every square it covers,
        // and the finished grid must be a full rectangle.
        let ragged = || Err("Table rows must all have the same number of cells".to_string());
        let mut taken: Vec<Vec<bool>> = vec![Vec::new(); children.len()];
        let mut columns = 0;
        for (r, row) in children.iter().enumerate() {
            let mut col = 0;
            for cell in row.get("content").and_then(Value::as_array).into_iter().flatten() {
                let span = |key: &str| cell.pointer(&format!("/attrs/{key}")).and_then(Value::as_u64).unwrap_or(1) as usize;
                let (colspan, rowspan) = (span("colspan"), span("rowspan"));
                if !(1..=50).contains(&colspan) || !(1..=50).contains(&rowspan) {
                    return Err("Table cell span must be a whole number from 1 to 50".into());
                }
                while taken[r].get(col).copied().unwrap_or(false) {
                    col += 1;
                }
                if r + rowspan > children.len() {
                    return ragged();
                }
                for covered in &mut taken[r..r + rowspan] {
                    if covered.len() < col + colspan {
                        covered.resize(col + colspan, false);
                    }
                    if covered[col..col + colspan].iter().any(|t| *t) {
                        return ragged();
                    }
                    covered[col..col + colspan].fill(true);
                }
                col += colspan;
                columns = columns.max(col);
            }
        }
        if taken.iter().any(|row| row.len() != columns || row.iter().any(|t| !t)) {
            return ragged();
        }
    }
    if kind == "listItem" && children[0].get("type").and_then(Value::as_str) != Some("paragraph") {
        return Err("List items must start with a paragraph".into());
    }
    for child in children {
        let child_kind = child.get("type").and_then(Value::as_str).unwrap_or("");
        let allowed = match kind {
            "doc" | "blockquote" | "listItem" => blocks.contains(&child_kind),
            "table" => child_kind == "tableRow",
            "tableRow" => ["tableCell", "tableHeader"].contains(&child_kind),
            // No nested tables in this scope.
            "tableCell" | "tableHeader" => blocks.contains(&child_kind) && child_kind != "table",
            "bulletList" | "orderedList" => child_kind == "listItem",
            "paragraph" | "heading" => inline.contains(&child_kind),
            "codeBlock" => child_kind == "text",
            _ => false,
        };
        if !allowed {
            return Err("Invalid rich text structure".into());
        }
        validate_node_in_context(child, depth + 1, inside_table || kind == "table", tolerate_tables)?;
    }
    Ok(())
}
pub(crate) fn atomic(path: &Path, bytes: &[u8]) -> Result<()> {
    let temp = path.with_extension(format!("folio-{}.tmp", Uuid::new_v4()));
    let mut file = File::create(&temp).map_err(err)?;
    if let Err(e) = file
        .write_all(bytes)
        .and_then(|()| file.sync_all())
        .and_then(|()| fs::rename(&temp, path))
    {
        // A full disk must not be left fuller. Only this call's own file goes.
        let _ = fs::remove_file(&temp);
        return Err(err(e));
    }
    File::open(path.parent().ok_or("Missing parent directory")?)
        .map_err(err)?
        .sync_all()
        .map_err(err)
}

#[cfg(test)]
mod tests {
    use super::*;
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
    #[test]
    fn a_failed_write_removes_its_own_temporary_file_and_nothing_else() {
        let t = tempfile::tempdir().unwrap();
        // A folder that holds something cannot be replaced, so the rename fails after the bytes are written.
        let target = t.path().join("Book.pwproject");
        fs::create_dir(&target).unwrap();
        fs::write(target.join("kept.txt"), "kept").unwrap();
        fs::write(t.path().join("Book.folio-other.tmp"), "another write's").unwrap();
        assert!(atomic(&target, b"words").is_err());
        let mut left: Vec<String> = fs::read_dir(t.path())
            .unwrap()
            .map(|e| e.unwrap().file_name().into_string().unwrap())
            .collect();
        left.sort();
        assert_eq!(left, ["Book.folio-other.tmp", "Book.pwproject"]);
        assert_eq!(fs::read_to_string(target.join("kept.txt")).unwrap(), "kept");
    }
    #[test]
    fn library_file_round_trips_and_is_not_a_project() {
        let t = tempfile::tempdir().unwrap();
        let mut s = Store::new(t.path().into()).unwrap();
        let p = project();
        s.save(&p).unwrap();
        assert_eq!(s.read_library().unwrap(), None);
        let original = r#"{"version":1,"folders":[],"placement":{},"order":{}}"#;
        s.write_library(original).unwrap();
        assert_eq!(s.read_library().unwrap().as_deref(), Some(original));
        assert_eq!(s.list().unwrap().projects.len(), 1);
    }
    #[test]
    fn invalid_library_write_preserves_existing_file() {
        let t = tempfile::tempdir().unwrap();
        let s = Store::new(t.path().into()).unwrap();
        let original = r#"{"version":1}"#;
        s.write_library(original).unwrap();
        assert!(s.write_library("{").is_err());
        assert_eq!(s.read_library().unwrap().as_deref(), Some(original));
        assert!(s.write_library(&" ".repeat(1_048_577)).is_err());
        assert_eq!(s.read_library().unwrap().as_deref(), Some(original));
    }
    #[test]
    fn second_library_write_keeps_a_backup_of_the_first() {
        let t = tempfile::tempdir().unwrap();
        let s = Store::new(t.path().into()).unwrap();
        let first = r#"{"version":1,"folders":[]}"#;
        let second = r#"{"version":1,"folders":[{"id":"f"}]}"#;
        s.write_library(first).unwrap();
        s.write_library(second).unwrap();
        assert_eq!(s.read_library().unwrap().as_deref(), Some(second));
        assert_eq!(fs::read_to_string(t.path().join("library.backup.json")).unwrap(), first);
    }
    fn section(text: &str) -> Entry {
        Entry {
            id: Uuid::new_v4().to_string(),
            kind: "section".into(),
            title: "Another".into(),
            content: serde_json::json!({"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":text}]}]}),
            text: text.into(),
            updated_at: "2026-10-14".into(),
            origin: None,
            extra: Default::default(),
        }
    }
    /// Runs one mirror pass for `id` the way the background task and Retry do.
    fn mirror(s: Store, id: &str) -> (Store, Result<()>) {
        let store = Mutex::new(s);
        let result = sync_mirrors(&store, &Mutex::new(()), Some(id))
            .into_iter()
            .map(|(_, r)| r)
            .collect::<Result<()>>();
        (store.into_inner().unwrap(), result)
    }
    fn count(s: &Store, id: &str, table: &str) -> i64 {
        s.connect(id, false)
            .unwrap()
            .query_row(&format!("SELECT count(*) FROM {table}"), [], |r| r.get(0))
            .unwrap()
    }
    #[test]
    fn restart_mirrors_backup_and_snapshots() {
        let temp = tempfile::tempdir().unwrap();
        let mut s = Store::new(temp.path().into()).unwrap();
        let mut p = project();
        s.save(&p).unwrap();
        let key = s.snapshot(&p.id, "Before workshop").unwrap();
        p.revision += 1;
        p.entries[0].text = "Rewritten".into();
        s.save(&p).unwrap();
        assert!(
            !temp.path().join(&p.id).join("manuscript.txt").exists(),
            "mirrors are written by the background pass, not by each save"
        );
        let (s, mirrored) = mirror(s, &p.id);
        mirrored.unwrap();
        drop(s);
        let mut s = Store::new(temp.path().into()).unwrap();
        assert_eq!(s.load(&p.id).unwrap(), p);
        assert!(temp
            .path()
            .join(&p.id)
            .join("previous-session.sqlite3")
            .exists());
        assert!(
            fs::read_to_string(temp.path().join(&p.id).join("manuscript.txt"))
                .unwrap()
                .contains("Rewritten")
        );
        let json: Project = serde_json::from_slice(
            &fs::read(temp.path().join(&p.id).join("project.json")).unwrap(),
        )
        .unwrap();
        assert_eq!(json, p);
        let mut old = s.version(&p.id, &key, false).unwrap();
        assert_eq!(old.entries[0].text, "Keep this.");
        old.revision = p.revision + 1;
        s.save(&old).unwrap();
        assert_eq!(s.read(&p.id).unwrap(), old);
        assert_eq!(s.versions(&p.id, true).unwrap().len(), 2);
    }
    #[test]
    fn malformed_stale_and_conflicting_writes_preserve_data() {
        let t = tempfile::tempdir().unwrap();
        let mut s = Store::new(t.path().into()).unwrap();
        let p = project();
        s.save(&p).unwrap();
        s.save(&p).unwrap();
        let mut bad = p.clone();
        bad.order.clear();
        bad.revision += 1;
        assert!(s.save(&bad).is_err());
        bad = p.clone();
        bad.title = "Conflict".into();
        assert!(s.save(&bad).is_err());
        bad = p.clone();
        bad.entries[0].text = "Conflict".into();
        assert!(s.save(&bad).is_err());
        assert_eq!(s.read(&p.id).unwrap(), p);
        assert!(s.load("../../other").is_err());
    }
    #[test]
    fn extraction_is_atomic_and_history_retains_source() {
        let t = tempfile::tempdir().unwrap();
        let mut s = Store::new(t.path().into()).unwrap();
        let mut p = project();
        s.save(&p).unwrap();
        let mut fragment = p.entries[0].clone();
        fragment.id = Uuid::new_v4().to_string();
        fragment.kind = "fragment".into();
        fragment.origin = Some(serde_json::json!({"sectionId":p.order[0]}));
        p.entries[0].text = "".into();
        p.entries[0].content = serde_json::json!({"type":"doc","content":[{"type":"paragraph"}]});
        p.entries.push(fragment);
        p.revision += 1;
        s.save(&p).unwrap();
        let actual = s.read(&p.id).unwrap();
        assert_eq!(actual.entries.len(), 2);
        assert_eq!(actual.entries[1].text, "Keep this.");
        assert_eq!(
            s.version(&p.id, "1", true).unwrap().entries[0].text,
            "Keep this."
        );
    }
    #[test]
    fn delta_saves_rebuild_the_project_from_entry_rows() {
        let t = tempfile::tempdir().unwrap();
        let mut s = Store::new(t.path().into()).unwrap();
        let mut p = project();
        let second = section("Second section.");
        p.order.push(second.id.clone());
        p.entries.push(second);
        s.save(&p).unwrap();
        // Only the changed entry travels; the other comes from its own row.
        p.revision = 2;
        p.entries[1].text = "Changed alone.".into();
        let change = |p: &Project, entries: Vec<Entry>, base| Change {
            header: p.header(),
            entries,
            base_revision: base,
        };
        s.save_changes(&change(&p, vec![p.entries[1].clone()], Some(1)))
            .unwrap();
        assert_eq!(s.read(&p.id).unwrap(), p);
        // The header row holds no prose.
        let header: String = s
            .connect(&p.id, false)
            .unwrap()
            .query_row("SELECT data FROM project", [], |r| r.get(0))
            .unwrap();
        assert!(!header.contains("Keep this.") && !header.contains("Changed alone."));
        // Retrying the same delta is a no-op; a different body at that revision is a conflict.
        s.save_changes(&change(&p, vec![p.entries[1].clone()], Some(1)))
            .unwrap();
        let mut other = p.entries[1].clone();
        other.text = "Something else".into();
        assert!(s
            .save_changes(&change(&p, vec![other], Some(1)))
            .unwrap_err()
            .contains("newer revision"));
        // A delta built on a revision the disk never reached is refused.
        p.revision = 3;
        assert!(s
            .save_changes(&change(&p, vec![], Some(7)))
            .unwrap_err()
            .contains("older than"));
        // Dropping an id from the header deletes that entry.
        let removed = p.entries.remove(1);
        p.order.retain(|id| id != &removed.id);
        s.save_changes(&change(&p, vec![], Some(2))).unwrap();
        assert_eq!(s.read(&p.id).unwrap(), p);
        assert_eq!(count(&s, &p.id, "entries"), 1);
        // A header naming an entry nobody sent, or an entry the header does not name, is refused.
        let mut missing = p.clone();
        missing.revision = 4;
        let ghost = section("Never sent.");
        missing.order.push(ghost.id.clone());
        missing.entries.push(ghost.clone());
        assert!(s
            .save_changes(&change(&missing, vec![], Some(3)))
            .unwrap_err()
            .contains("missing"));
        let mut stray = p.clone();
        stray.revision = 4;
        assert!(s
            .save_changes(&change(&stray, vec![ghost], Some(3)))
            .is_err());
        // A brand-new project must arrive whole.
        let fresh = project();
        assert!(s
            .save_changes(&change(&fresh, vec![], None))
            .unwrap_err()
            .contains("missing"));
        assert_eq!(s.read(&p.id).unwrap(), p);
    }
    #[test]
    fn history_shares_unchanged_entries_and_prunes_by_age() {
        let t = tempfile::tempdir().unwrap();
        let mut s = Store::new(t.path().into()).unwrap();
        let mut p = project();
        let second = section("Untouched section.");
        p.order.push(second.id.clone());
        p.entries.push(second);
        s.save(&p).unwrap();
        for revision in 2..=6 {
            p.revision = revision;
            p.entries[0].text = format!("Draft {revision}");
            s.save(&p).unwrap();
        }
        // Revisions 1-5 are history; the untouched section is stored once.
        assert_eq!(count(&s, &p.id, "history"), 5);
        assert_eq!(count(&s, &p.id, "history_blobs"), 6);
        assert_eq!(
            s.version(&p.id, "3", true).unwrap().entries[0].text,
            "Draft 3"
        );
        assert_eq!(
            s.version(&p.id, "3", true).unwrap().entries[1].text,
            "Untouched section."
        );
        // Age revisions 1-4 to two days ago, within one hour: only the newest of them survives.
        let two_days_ago = chrono::Utc::now().timestamp() - 2 * 24 * 3600;
        let hour = two_days_ago - two_days_ago.rem_euclid(3600);
        s.connect(&p.id, false)
            .unwrap()
            .execute(
                "UPDATE history SET saved_at=?1+revision WHERE revision<=4",
                [hour],
            )
            .unwrap();
        p.revision = 7;
        p.entries[0].text = "Draft 7".into();
        s.save(&p).unwrap();
        let kept: Vec<String> = s
            .versions(&p.id, true)
            .unwrap()
            .into_iter()
            .map(|v| v.id)
            .collect();
        assert_eq!(kept, ["6", "5", "4"]);
        // Blobs only used by pruned revisions are gone; shared ones remain.
        assert_eq!(count(&s, &p.id, "history_blobs"), 4);
        assert_eq!(
            s.version(&p.id, "4", true).unwrap().entries[1].text,
            "Untouched section."
        );
        assert!(s.version(&p.id, "2", true).is_err());
    }
    #[test]
    fn retention_keeps_recent_saves_then_thins_by_time() {
        let now: i64 = 1_000_000_000;
        let minute = 60;
        let mut rows = vec![];
        let mut revision = 0;
        let mut at = |t: i64| {
            revision += 1;
            rows.push((revision, t));
            revision
        };
        // Three days ago: four saves inside one clock hour, one in the next hour.
        let old_hour = (now - 3 * 24 * 3600).div_euclid(3600) * 3600;
        let old: Vec<i64> = [5, 20, 40, 55].map(|m| at(old_hour + m * minute)).into();
        let next_hour = at(old_hour + 65 * minute);
        // Two hours ago: three saves in one 5-minute window, one in the next.
        let window = (now - 2 * 3600).div_euclid(300) * 300;
        let day: Vec<i64> = [0, 60, 120].map(|s| at(window + s)).into();
        let next_window = at(window + 300);
        // The last ten minutes: every save, even seconds apart.
        let recent: Vec<i64> = (0..20).map(|i| at(now - 9 * minute + i * 5)).collect();
        let keep = retained(&rows, now);
        assert!(keep.contains(&old[3]) && !old[..3].iter().any(|r| keep.contains(r)));
        assert!(keep.contains(&next_hour));
        assert!(keep.contains(&day[2]) && !day[..2].iter().any(|r| keep.contains(r)));
        assert!(keep.contains(&next_window));
        assert!(recent.iter().all(|r| keep.contains(r)));
        assert_eq!(keep.len(), 2 + 2 + recent.len());
        // Thinning is stable: pruning what is already pruned keeps the same rows.
        let survivors: Vec<_> = rows
            .iter()
            .copied()
            .filter(|(r, _)| keep.contains(r))
            .collect();
        assert_eq!(retained(&survivors, now), keep);
        // The cap keeps the newest saves.
        let flood: Vec<(i64, i64)> = (1..=HISTORY_CAP as i64 + 50).map(|r| (r, now)).collect();
        let capped = retained(&flood, now);
        assert_eq!(capped.len(), HISTORY_CAP);
        assert!(capped.contains(&(HISTORY_CAP as i64 + 50)) && !capped.contains(&50));
    }
    #[test]
    fn migrates_a_version_1_database() {
        let t = tempfile::tempdir().unwrap();
        let id = "6c1f3d4e-1b2a-4c3d-8e9f-0a1b2c3d4e5f";
        fs::create_dir_all(t.path().join(id)).unwrap();
        fs::copy(
            Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures/v1-project.sqlite3"),
            t.path().join(id).join("project.sqlite3"),
        )
        .unwrap();
        let mut s = Store::new(t.path().into()).unwrap();
        let p = s.load(id).unwrap();
        let version: i64 = s
            .connect(id, false)
            .unwrap()
            .pragma_query_value(None, "user_version", |r| r.get(0))
            .unwrap();
        assert_eq!(version, SCHEMA_VERSION);
        assert_eq!(p.title, "Fixture essay");
        assert_eq!(p.revision, 3);
        assert_eq!(p.entries.len(), 2);
        assert_eq!(p.entries[0].text, "Second pass.");
        assert_eq!(p.entries[1].text, "A fragment.");
        assert_eq!(s.list().unwrap().projects[0].title, "Fixture essay");
        // History survives with entry versions shared between revisions.
        assert_eq!(s.versions(id, true).unwrap().len(), 2);
        assert_eq!(
            s.version(id, "1", true).unwrap().entries[0].text,
            "Keep this."
        );
        assert_eq!(
            s.version(id, "2", true).unwrap().entries[0].text,
            "Second pass."
        );
        assert_eq!(count(&s, id, "history_blobs"), 2);
        let snapshots = s.versions(id, false).unwrap();
        assert_eq!(snapshots[0].name, "First draft");
        assert_eq!(
            s.version(id, &snapshots[0].id, false).unwrap().entries[0].text,
            "Keep this."
        );
        // And the migrated project keeps saving.
        let mut next = p.clone();
        next.revision = 4;
        next.entries[1].text = "Fragment, revised.".into();
        s.save(&next).unwrap();
        assert_eq!(s.read(id).unwrap(), next);
        assert_eq!(s.version(id, "3", true).unwrap(), p);
    }
    #[test]
    fn refuses_a_database_saved_by_a_newer_version() {
        let t = tempfile::tempdir().unwrap();
        let id = "6c1f3d4e-1b2a-4c3d-8e9f-0a1b2c3d4e5f";
        fs::create_dir_all(t.path().join(id)).unwrap();
        let db = Connection::open(t.path().join(id).join("project.sqlite3")).unwrap();
        db.pragma_update(None, "user_version", SCHEMA_VERSION + 1).unwrap();
        drop(db);
        let mut s = Store::new(t.path().into()).unwrap();
        let e = s.load(id).unwrap_err();
        assert!(
            e.contains("newer version of Writing Software"),
            "unexpected error: {e}"
        );
    }
    #[test]
    fn mirror_failure_can_be_retried_without_losing_commit() {
        let t = tempfile::tempdir().unwrap();
        let mut s = Store::new(t.path().into()).unwrap();
        let p = project();
        let dir = s.dir(&p.id).unwrap();
        fs::create_dir_all(dir.join("manuscript.txt")).unwrap();
        s.save(&p).unwrap();
        let (s, failed) = mirror(s, &p.id);
        assert!(failed.unwrap_err().contains("Database saved"));
        assert_eq!(s.read(&p.id).unwrap(), p);
        fs::remove_dir(dir.join("manuscript.txt")).unwrap();
        // The failed project stays pending, so the next pass (or Retry) repairs it.
        let (s, repaired) = mirror(s, &p.id);
        repaired.unwrap();
        assert!(dir.join("manuscript.txt").is_file());
        let (_, idle) = mirror(s, &p.id);
        idle.unwrap();
    }
    #[test]
    fn stale_portable_copy_is_repaired_after_a_restart() {
        // An acknowledged save, then the process ends before the background mirror pass.
        let t = tempfile::tempdir().unwrap();
        let mut s = Store::new(t.path().into()).unwrap();
        let mut p = project();
        s.save(&p).unwrap();
        let (mut s, first) = mirror(s, &p.id);
        first.unwrap();
        p.revision += 1;
        p.entries[0].text = "Acknowledged before the mirror pass".into();
        s.save(&p).unwrap();
        drop(s);
        let mut restarted = Store::new(t.path().into()).unwrap();
        assert_eq!(restarted.load(&p.id).unwrap(), p);
        let (_, repaired) = mirror(restarted, &p.id);
        repaired.unwrap();
        let mirrored: Project =
            serde_json::from_slice(&fs::read(t.path().join(&p.id).join("project.json")).unwrap()).unwrap();
        assert_eq!(mirrored, p);
    }
    fn upload(bytes: &[u8]) -> AssetUpload {
        use base64::Engine;
        AssetUpload {
            id: crate::assets::tests::id_of(bytes),
            meta: crate::assets::tests::meta_of(bytes),
            data: base64::engine::general_purpose::STANDARD.encode(bytes),
        }
    }
    fn with_image(mut p: Project, asset_id: &str) -> Project {
        p.revision += 1;
        p.entries[0].content = serde_json::json!({"type":"doc","content":[
            {"type":"paragraph","content":[{"type":"text","text":"Keep this."}]},
            {"type":"image","attrs":{"assetId":asset_id,"alt":"Harbor map","title":null,"width":null,"height":null}},
            {"type":"table","content":[
                {"type":"tableRow","content":[
                    {"type":"tableHeader","content":[{"type":"paragraph","content":[{"type":"text","text":"Year"}]}]},
                    {"type":"tableHeader","content":[{"type":"paragraph","content":[{"type":"text","text":"Ships"}]}]}]},
                {"type":"tableRow","content":[
                    {"type":"tableCell","content":[{"type":"paragraph","content":[{"type":"text","text":"1890"}]}]},
                    {"type":"tableCell","content":[{"type":"paragraph"}]}]}]}]});
        p
    }
    #[test]
    fn asset_references_require_staged_bytes_and_reach_mirrors() {
        let t = tempfile::tempdir().unwrap();
        let mut s = Store::new(t.path().into()).unwrap();
        let p = project();
        s.save(&p).unwrap();
        let bytes = crate::assets::tests::png(2, 3);
        let image = upload(&bytes);
        let edited = with_image(p.clone(), &image.id);
        assert!(s.save(&edited).unwrap_err().contains("missing from the project's storage"));
        assert_eq!(s.read(&p.id).unwrap(), p, "a rejected edit must not change the project");
        let mut forged = image.clone();
        forged.data = upload(&crate::assets::tests::png(3, 3)).data;
        assert!(s.stage_assets(&p.id, &[forged]).unwrap_err().contains("do not match"));
        let staged = s.stage_assets(&p.id, std::slice::from_ref(&image)).unwrap();
        assert_eq!((staged[0].width, staged[0].height), (2, 3));
        s.save(&edited).unwrap();
        assert_eq!(s.read(&p.id).unwrap(), edited);
        assert_eq!(s.read_asset(&p.id, &image.id).unwrap(), bytes);
        let other = project();
        s.save(&other).unwrap();
        assert!(s.read_asset(&other.id, &image.id).is_err(), "assets are scoped to their project");
        let (_, mirrored) = mirror(s, &p.id);
        mirrored.unwrap();
        let file = t.path().join(&p.id).join("attachments").join(format!("{}.png", image.id));
        assert_eq!(fs::read(file).unwrap(), bytes);
    }
    #[test]
    fn used_assets_names_every_file_of_the_project_and_its_versions() {
        let fixture: Value = serde_json::from_str(include_str!("../../tests/fixtures/asset-refs.json")).unwrap();
        let read = |v: &Value| serde_json::from_value::<Project>(v.clone()).unwrap();
        let mut used = used_assets(&read(&fixture["project"]));
        for version in fixture["versions"].as_array().unwrap() {
            used.extend(used_assets(&read(version)));
        }
        let expected: HashSet<String> = serde_json::from_value(fixture["expected"]["all"].clone()).unwrap();
        assert_eq!(used, expected);
    }
    #[test]
    fn source_pdfs_reach_the_attachments_mirror() {
        let t = tempfile::tempdir().unwrap();
        let mut s = Store::new(t.path().into()).unwrap();
        let p = project();
        s.save(&p).unwrap();
        let bytes = crate::assets::tests::pdf("1 0 obj <<>> endobj");
        let file = upload(&bytes);
        s.stage_assets(&p.id, std::slice::from_ref(&file)).unwrap();
        let mut edited = p.clone();
        edited.revision += 1;
        edited.extra.insert(
            "research".into(),
            serde_json::json!({"sources":[
                {"id":"s1","title":"Harbor","authors":[],"kind":"book","pdf":{"assetId":file.id,"name":"harbor.pdf","byteLength":bytes.len()}},
                {"id":"s2","title":"Missing","authors":[],"kind":"book","pdf":{"assetId":"f".repeat(64),"name":"gone.pdf","byteLength":1}}],
                "notes":[],"footnotes":[]}),
        );
        s.save(&edited).unwrap();
        assert_eq!(s.read_asset(&p.id, &file.id).unwrap(), bytes);
        let (_, mirrored) = mirror(s, &p.id);
        mirrored.unwrap();
        let mirrored = t.path().join(&p.id).join("attachments").join(format!("{}.pdf", file.id));
        assert_eq!(fs::read(mirrored).unwrap(), bytes);
    }
    #[test]
    fn source_page_copies_reach_the_attachments_mirror() {
        let t = tempfile::tempdir().unwrap();
        let mut s = Store::new(t.path().into()).unwrap();
        let p = project();
        s.save(&p).unwrap();
        let bytes = b"<!doctype html><main>Saved page</main>".to_vec();
        let file = upload(&bytes);
        s.stage_assets(&p.id, std::slice::from_ref(&file)).unwrap();
        let mut edited = p.clone();
        edited.revision += 1;
        edited.extra.insert(
            "research".into(),
            serde_json::json!({"sources":[
                {"id":"s1","title":"Harbor","authors":[],"kind":"website","snapshot":{"assetId":file.id,"fetchedAt":"2026-01-02T03:04:05.000Z"}}],
                "notes":[],"footnotes":[]}),
        );
        s.save(&edited).unwrap();
        assert_eq!(s.read_asset(&p.id, &file.id).unwrap(), bytes);
        let (_, mirrored) = mirror(s, &p.id);
        mirrored.unwrap();
        let mirrored = t.path().join(&p.id).join("attachments").join(format!("{}.html", file.id));
        assert_eq!(fs::read(mirrored).unwrap(), bytes);
    }
    #[test]
    fn standalone_pdfs_reach_the_attachments_mirror() {
        let t = tempfile::tempdir().unwrap();
        let mut s = Store::new(t.path().into()).unwrap();
        let p = project();
        s.save(&p).unwrap();
        let bytes = crate::assets::tests::pdf("1 0 obj <<>> endobj");
        let file = upload(&bytes);
        s.stage_assets(&p.id, std::slice::from_ref(&file)).unwrap();
        let mut edited = p.clone();
        edited.revision += 1;
        edited.extra.insert(
            "research".into(),
            serde_json::json!({"sources":[],"notes":[],"footnotes":[],
                "pdfs":[{"id":"p1","name":"loose.pdf","assetId":file.id,"byteLength":bytes.len()}]}),
        );
        s.save(&edited).unwrap();
        assert_eq!(s.read_asset(&p.id, &file.id).unwrap(), bytes);
        let (_, mirrored) = mirror(s, &p.id);
        mirrored.unwrap();
        let mirrored = t.path().join(&p.id).join("attachments").join(format!("{}.pdf", file.id));
        assert_eq!(fs::read(mirrored).unwrap(), bytes);
    }
    #[test]
    fn new_project_and_its_assets_commit_together() {
        let t = tempfile::tempdir().unwrap();
        let mut s = Store::new(t.path().into()).unwrap();
        let bytes = crate::assets::tests::png(4, 4);
        let image = upload(&bytes);
        let mut broken = with_image(project(), &image.id);
        broken.order.push(Uuid::new_v4().to_string());
        let change = |p: &Project| Change { header: p.header(), entries: p.entries.clone(), base_revision: None };
        assert!(s.create_project_with_assets(&change(&broken), std::slice::from_ref(&image)).is_err());
        assert!(s.read_asset(&broken.id, &image.id).is_err(), "failed creation leaves no stored image");
        assert!(!t.path().join(&broken.id).exists(), "failed creation leaves no folder");
        assert!(s.list().unwrap().damaged.is_empty(), "failed creation leaves no damaged row");
        let good = with_image(project(), &image.id);
        s.create_project_with_assets(&change(&good), std::slice::from_ref(&image)).unwrap();
        assert_eq!(s.load(&good.id).unwrap(), good);
        assert!(s.create_project_with_assets(&change(&good), &[image]).unwrap_err().contains("already exists"));
    }
    /// CB-15: a backup's project.json names pictures and PDFs but carries none of them. Record
    /// what the native store does when such a project is created with no uploads.
    #[test]
    fn backup_project_json_without_its_uploads_is_refused_for_images_but_not_for_pdfs() {
        let t = tempfile::tempdir().unwrap();
        let mut s = Store::new(t.path().into()).unwrap();
        let pdf_id = "a".repeat(64);
        let image_id = "b".repeat(64);
        let change = |p: &Project| Change { header: p.header(), entries: p.entries.clone(), base_revision: None };
        let research = serde_json::json!({"sources":[
            {"id":"s1","title":"Harbor","authors":[],"kind":"book","pdf":{"assetId":pdf_id,"name":"harbor.pdf","byteLength":10}}],
            "notes":[],"footnotes":[]});
        // An image that was not uploaded: the whole project is refused and nothing is stored.
        let mut with_missing_image = with_image(project(), &image_id);
        with_missing_image.extra.insert("research".into(), research.clone());
        let error = s.create_project_with_assets(&change(&with_missing_image), &[]).unwrap_err();
        assert!(error.contains("missing from the project's storage"), "{error}");
        // CB-15b: the refusal is decided before anything is created, so no folder and no empty
        // database is left behind, the listing shows no damaged row, and the id stays free.
        assert!(!t.path().join(&with_missing_image.id).exists(), "a refused import leaves no folder");
        assert!(s.read(&with_missing_image.id).is_err(), "no project was stored");
        let listing = s.list().unwrap();
        assert!(listing.projects.is_empty(), "no healthy project is listed");
        assert!(listing.damaged.is_empty(), "no damaged row: {:?}", listing.damaged);
        assert!(s.read_asset(&with_missing_image.id, &pdf_id).is_err(), "the PDF was not stored either");
        // The same id can be imported again once the file is complete: here, with the picture supplied.
        let png = crate::assets::tests::png(4, 4);
        let image = upload(&png);
        let mut complete = with_image(project(), &image.id);
        complete.id = with_missing_image.id.clone();
        s.create_project_with_assets(&change(&complete), std::slice::from_ref(&image)).unwrap();
        assert_eq!(s.load(&complete.id).unwrap(), complete);
        // A source PDF that was not uploaded: creation succeeds, the reference dangles, and the
        // PDF cannot be read back.
        let mut with_missing_pdf = project();
        with_missing_pdf.extra.insert("research".into(), research);
        s.create_project_with_assets(&change(&with_missing_pdf), &[]).unwrap();
        assert_eq!(s.read(&with_missing_pdf.id).unwrap(), with_missing_pdf);
        assert_eq!(
            s.read_asset(&with_missing_pdf.id, &pdf_id).unwrap_err(),
            "This image is not stored in the project."
        );
        // A saved page copy that was not uploaded: like the PDF, Rust checks only pictures, so
        // creation succeeds with the reference dangling.
        let page_id = "c".repeat(64);
        let mut with_missing_page = project();
        with_missing_page.extra.insert("research".into(), serde_json::json!({"sources":[
            {"id":"s2","title":"Harbor page","authors":[],"kind":"website","snapshot":{"assetId":page_id,"name":"page.html","byteLength":10}}],
            "notes":[],"footnotes":[]}));
        s.create_project_with_assets(&change(&with_missing_page), &[]).unwrap();
        assert_eq!(s.read(&with_missing_page.id).unwrap(), with_missing_page);
        assert!(s.read_asset(&with_missing_page.id, &page_id).is_err(), "the page copy cannot be read back");
    }
    /// CB-15: the portable project.json the mirror pass writes is a whole project with the PDF
    /// reference intact, so a backup's project.json can be read straight back as a project.
    #[test]
    fn backup_project_json_is_a_whole_project_with_its_pdf_reference() {
        let t = tempfile::tempdir().unwrap();
        let mut s = Store::new(t.path().into()).unwrap();
        let p = project();
        s.save(&p).unwrap();
        let bytes = crate::assets::tests::pdf("1 0 obj <<>> endobj");
        let file = upload(&bytes);
        s.stage_assets(&p.id, std::slice::from_ref(&file)).unwrap();
        let mut edited = p.clone();
        edited.revision += 1;
        edited.extra.insert(
            "research".into(),
            serde_json::json!({"sources":[
                {"id":"s1","title":"Harbor","authors":[],"kind":"book","pdf":{"assetId":file.id,"name":"harbor.pdf","byteLength":bytes.len()}}],
                "notes":[],"footnotes":[]}),
        );
        s.save(&edited).unwrap();
        let saved = s.read(&edited.id).unwrap();
        let (_, mirrored) = mirror(s, &p.id);
        mirrored.unwrap();
        let text = fs::read_to_string(t.path().join(&p.id).join("project.json")).unwrap();
        let json: Value = serde_json::from_str(&text).unwrap();
        // The keys TypeScript's validateProject requires (src/model.ts), all present.
        for key in ["id", "title", "createdAt", "updatedAt", "revision", "entries", "order"] {
            assert!(json.get(key).is_some(), "project.json lacks {key}");
        }
        assert_eq!(json["revision"], 2);
        assert!(json["entries"][0].get("content").is_some() && json["entries"][0].get("text").is_some());
        // The PDF reference is intact, and the file reads back as exactly the saved project.
        assert_eq!(json["research"]["sources"][0]["pdf"]["assetId"], file.id);
        assert_eq!(serde_json::from_value::<Project>(json).unwrap(), saved);
        // The PDF itself sits beside it in attachments/, which is where a restore must fetch it from.
        let attached = t.path().join(&p.id).join("attachments").join(format!("{}.pdf", file.id));
        assert_eq!(fs::read(attached).unwrap(), bytes);
    }
    #[test]
    fn version_two_databases_gain_assets_after_a_backup() {
        let t = tempfile::tempdir().unwrap();
        let mut s = Store::new(t.path().into()).unwrap();
        let p = project();
        s.save(&p).unwrap();
        let dir = s.dir(&p.id).unwrap();
        {
            let db = Connection::open(dir.join("project.sqlite3")).unwrap();
            db.execute_batch("DROP TABLE assets; PRAGMA user_version=2;").unwrap();
        }
        assert_eq!(s.load(&p.id).unwrap(), p);
        let backup = Connection::open(dir.join("before-images.sqlite3")).unwrap();
        let old: i64 = backup.pragma_query_value(None, "user_version", |r| r.get(0)).unwrap();
        assert_eq!(old, 2);
        let version: i64 = s.connect(&p.id, false).unwrap().pragma_query_value(None, "user_version", |r| r.get(0)).unwrap();
        assert_eq!(version, SCHEMA_VERSION);
        assert_eq!(count(&s, &p.id, "assets"), 0);
    }
    #[test]
    fn tables_must_be_rectangular_and_unnested_with_spans_counted() {
        let cell = |kind: &str| serde_json::json!({"type":kind,"content":[{"type":"paragraph"}]});
        let span = |kind: &str, col: i64, rowspan: i64| serde_json::json!({"type":kind,"attrs":{"colspan":col,"rowspan":rowspan,"colwidth":null},"content":[{"type":"paragraph"}]});
        let table = |rows: Vec<Value>| serde_json::json!({"type":"doc","content":[{"type":"table","content":rows}]});
        let row = |cells: Vec<Value>| serde_json::json!({"type":"tableRow","content":cells});
        assert!(validate_node(&table(vec![row(vec![cell("tableHeader"), cell("tableHeader")]), row(vec![cell("tableCell"), cell("tableCell")])]), 0).is_ok());
        assert!(validate_node(&table(vec![row(vec![cell("tableCell"), cell("tableCell")]), row(vec![cell("tableCell")])]), 0).unwrap_err().contains("same number"));
        // A merged table saves: a colspan, and a rowspan that the next row leaves room for.
        assert!(validate_node(&table(vec![row(vec![span("tableHeader", 2, 1)]), row(vec![cell("tableCell"), cell("tableCell")])]), 0).is_ok());
        assert!(validate_node(&table(vec![row(vec![span("tableCell", 1, 2), cell("tableCell")]), row(vec![cell("tableCell")])]), 0).is_ok());
        let widths = serde_json::json!({"type":"tableCell","attrs":{"colspan":2,"rowspan":1,"colwidth":[120,80]},"content":[{"type":"paragraph"}]});
        assert!(validate_node(&table(vec![row(vec![widths])]), 0).is_ok());
        // Ragged once spans are counted, or a span running past the table, is refused.
        assert!(validate_node(&table(vec![row(vec![span("tableCell", 2, 1)]), row(vec![cell("tableCell")])]), 0).unwrap_err().contains("same number"));
        assert!(validate_node(&table(vec![row(vec![span("tableCell", 1, 2), cell("tableCell")]), row(vec![cell("tableCell"), cell("tableCell")])]), 0).unwrap_err().contains("same number"));
        assert!(validate_node(&table(vec![row(vec![span("tableCell", 1, 2)])]), 0).unwrap_err().contains("same number"));
        // Span size: 1 to 50 whole numbers only.
        assert!(validate_node(&table(vec![row(vec![span("tableCell", 0, 1)])]), 0).unwrap_err().contains("span"));
        assert!(validate_node(&table(vec![row(vec![span("tableCell", 1, 51)])]), 0).unwrap_err().contains("span"));
        let text_span = serde_json::json!({"type":"tableCell","attrs":{"colspan":"2"},"content":[{"type":"paragraph"}]});
        assert!(validate_node(&table(vec![row(vec![text_span])]), 0).unwrap_err().contains("span"));
        let wide = serde_json::json!({"type":"tableCell","attrs":{"colspan":50,"rowspan":1},"content":[{"type":"paragraph"}]});
        assert!(validate_node(&table(vec![row(vec![wide])]), 0).is_ok());
        let bad_width = serde_json::json!({"type":"tableCell","attrs":{"colwidth":["wide"]},"content":[{"type":"paragraph"}]});
        assert!(validate_node(&table(vec![row(vec![bad_width])]), 0).unwrap_err().contains("width"));
        let nested = serde_json::json!({"type":"tableCell","content":[{"type":"table","content":[row(vec![cell("tableCell")])]}]});
        assert!(validate_node(&table(vec![row(vec![nested])]), 0).is_err());
        let inner = serde_json::json!({"type":"table","content":[row(vec![cell("tableCell")])]});
        let quoted = serde_json::json!({"type":"blockquote","content":[inner.clone()]});
        assert!(validate_node(&serde_json::json!({"type":"doc","content":[quoted.clone()]}), 0).is_ok());
        let indirect = serde_json::json!({"type":"tableCell","content":[quoted]});
        assert!(validate_node(&table(vec![row(vec![indirect])]), 0).is_err(), "Nested table hidden in a blockquote must be rejected");
        let bad_image = serde_json::json!({"type":"doc","content":[{"type":"image","attrs":{"assetId":"https://example.com/x.png"}}]});
        assert!(validate_node(&bad_image, 0).unwrap_err().contains("Invalid image"));
    }
    #[test]
    fn table_span_and_width_edge_cases_are_refused() {
        let cell = |kind: &str| serde_json::json!({"type":kind,"content":[{"type":"paragraph"}]});
        let with = |attrs: Value| serde_json::json!({"type":"tableCell","attrs":attrs,"content":[{"type":"paragraph"}]});
        let table = |rows: Vec<Value>| serde_json::json!({"type":"doc","content":[{"type":"table","content":rows}]});
        let row = |cells: Vec<Value>| serde_json::json!({"type":"tableRow","content":cells});
        // A fractional span is not a whole number.
        let fractional = with(serde_json::json!({"colspan":2.5,"rowspan":1}));
        assert!(validate_node(&table(vec![row(vec![fractional])]), 0).unwrap_err().contains("span"));
        // Widths: negative and over 100000 are refused, 0 and 100000 pass.
        let negative = with(serde_json::json!({"colwidth":[-1]}));
        assert!(validate_node(&table(vec![row(vec![negative])]), 0).unwrap_err().contains("width"));
        let huge = with(serde_json::json!({"colwidth":[100001]}));
        assert!(validate_node(&table(vec![row(vec![huge])]), 0).unwrap_err().contains("width"));
        let edge = with(serde_json::json!({"colwidth":[0, 100000]}));
        assert!(validate_node(&table(vec![row(vec![edge])]), 0).is_ok());
        // A colspan that runs into a rowspan reaching down from the row above is refused.
        let tall = with(serde_json::json!({"colspan":1,"rowspan":2}));
        let wide = with(serde_json::json!({"colspan":2,"rowspan":1}));
        let overlap = table(vec![row(vec![cell("tableCell"), tall]), row(vec![wide])]);
        assert!(validate_node(&overlap, 0).unwrap_err().contains("same number"));
    }
    #[test]
    fn text_format_with_colour_and_highlight_and_image_caption_save() {
        // Guard for MY24: textFormat marks carry `color` and `highlight` names (plan attribute names).
        let marked = serde_json::json!({"type":"doc","content":[
            {"type":"paragraph","attrs":{"textAlign":"justify"},"content":[{"type":"text","text":"Marked","marks":[{"type":"textFormat","attrs":{"color":"red","highlight":"yellow"}}]}]}]});
        assert!(validate_node(&marked, 0).is_ok());
        // MY29: caption is optional plain text.
        let image = |caption: Value| serde_json::json!({"type":"doc","content":[{"type":"image","attrs":{"assetId":"b".repeat(64),"caption":caption}}]});
        assert!(validate_node(&image(Value::Null), 0).is_ok());
        assert!(validate_node(&image(serde_json::json!("Fig. 1")), 0).is_ok());
        assert!(validate_node(&image(serde_json::json!(5)), 0).unwrap_err().contains("Invalid image"));
    }
    /// D2: raised and lowered text are two marks of the editor's schema; a project that uses them saves and
    /// reopens with every one, and an unknown mark is still refused.
    #[test]
    fn raised_and_lowered_text_saves_and_reopens_and_other_marks_are_still_refused() {
        let doc = |marks: Value| serde_json::json!({"type":"doc","content":[{"type":"paragraph","content":[
            {"type":"text","text":"x"},{"type":"text","text":"2","marks":marks}]}]});
        let t = tempfile::tempdir().unwrap();
        let mut s = Store::new(t.path().into()).unwrap();
        let mut p = project();
        for (i, mark) in ["superscript", "subscript"].into_iter().enumerate() {
            p.revision += i64::from(i > 0);
            p.entries[0].content = doc(serde_json::json!([{"type":"bold"},{"type":mark}]));
            s.save(&p).unwrap();
            assert_eq!(s.load(&p.id).unwrap(), p);
        }
        drop(s);
        let mut again = Store::new(t.path().into()).unwrap();
        assert_eq!(again.load(&p.id).unwrap(), p);
        let refused = validate_node(&doc(serde_json::json!([{"type":"wiggle"}])), 0).unwrap_err();
        assert!(refused.contains("Unsupported text formatting"));
    }
    #[test]
    fn failed_sql_write_rolls_back() {
        let t = tempfile::tempdir().unwrap();
        let mut s = Store::new(t.path().into()).unwrap();
        let mut p = project();
        s.save(&p).unwrap();
        let db = s.connect(&p.id, false).unwrap();
        db.execute_batch("CREATE TRIGGER reject_update BEFORE UPDATE ON project BEGIN SELECT RAISE(ABORT,'simulated disk failure'); END;").unwrap();
        p.revision += 1;
        p.entries[0].text = "Do not partially save".into();
        assert!(s.save(&p).is_err());
        assert_eq!(s.read(&p.id).unwrap().revision, 1);
        let stored: String = db
            .query_row("SELECT data FROM entries", [], |r| r.get(0))
            .unwrap();
        assert!(!stored.contains("Do not partially save"));
        assert_eq!(count(&s, &p.id, "history"), 0);
    }

    #[test]
    fn one_damaged_folder_does_not_hide_healthy_projects() {
        let t = tempfile::tempdir().unwrap();
        let mut s = Store::new(t.path().into()).unwrap();
        let p = project();
        s.save(&p).unwrap();
        let broken = Uuid::new_v4().to_string();
        fs::create_dir(t.path().join(&broken)).unwrap();
        let listing = s.list().unwrap();
        assert_eq!(listing.projects.len(), 1);
        assert_eq!(listing.projects[0].id, p.id);
        assert_eq!(listing.damaged, vec![broken]);
    }
    #[test]
    fn delete_sets_the_folder_aside_instead_of_erasing_it() {
        let t = tempfile::tempdir().unwrap();
        let mut s = Store::new(t.path().into()).unwrap();
        let p = project();
        s.save(&p).unwrap();
        s.delete(&p.id).unwrap();
        assert!(s.list().unwrap().projects.is_empty());
        assert!(t
            .path()
            .join(format!("{}.deleted", p.id))
            .join("project.sqlite3")
            .is_file());
        assert!(s.delete(&p.id).is_err());
    }
    #[test]
    fn deleting_a_project_with_pending_copies_does_not_block_quit() {
        let t = tempfile::tempdir().unwrap();
        let mut s = Store::new(t.path().into()).unwrap();
        let p = project();
        s.save(&p).unwrap();
        s.delete(&p.id).unwrap();
        let (_, result) = mirror(s, &p.id);
        assert!(result.is_ok(), "{}", result.unwrap_err());
    }
    #[test]
    fn rejects_newer_schemas_and_malformed_rich_text() {
        let t = tempfile::tempdir().unwrap();
        let mut store = Store::new(t.path().into()).unwrap();
        let mut p = project();
        store.save(&p).unwrap();
        p.revision += 1;
        p.entries[0].content = serde_json::json!({"type":"doc","content":[{"type":"unknown"}]});
        assert!(store.save(&p).is_err());
        assert_eq!(store.read(&p.id).unwrap().revision, 1);
        let db = store.connect(&p.id, false).unwrap();
        db.pragma_update(None, "user_version", 99).unwrap();
        assert!(store.load(&p.id).unwrap_err().contains("newer version"));
    }
    /// OW-2: a stored table whose grid does not fit opens and can be kept in a snapshot, so the front end can repair
    /// it; every other fault still refuses with today's message, and saving such a table still refuses.
    #[test]
    fn a_malformed_table_opens_and_snapshots_but_nothing_else_is_relaxed() {
        let cell = |text: &str| serde_json::json!({"type":"tableCell","content":[{"type":"paragraph","content":[{"type":"text","text":text}]}]});
        let wide = serde_json::json!({"type":"tableCell","attrs":{"colspan":0,"colwidth":[-3]},"content":[{"type":"paragraph"}]});
        let doc = |blocks: Vec<Value>| serde_json::json!({"type":"doc","content":blocks});
        let table = |rows: Vec<Value>| serde_json::json!({"type":"table","content":rows});
        let row = |cells: Vec<Value>| serde_json::json!({"type":"tableRow","content":cells});
        let ragged = table(vec![row(vec![cell("a"), cell("b")]), row(vec![cell("c")])]);
        let plant = |store: &Store, id: &str, entry: &Entry, content: &Value| {
            let mut e = entry.clone();
            e.content = content.clone();
            let db = store.connect(id, false).unwrap();
            db.execute("UPDATE entries SET data=?1 WHERE id=?2", params![serde_json::to_string(&e).unwrap(), e.id]).unwrap();
        };
        let t = tempfile::tempdir().unwrap();
        let mut store = Store::new(t.path().into()).unwrap();
        let p = project();
        store.save(&p).unwrap();
        // A good opening leaves the previous-session backup; a tolerated one must not overwrite it.
        store.load(&p.id).unwrap();
        let backup = store.dir(&p.id).unwrap().join("previous-session.sqlite3");
        let good_backup = fs::read(&backup).unwrap();
        for bad in [doc(vec![ragged.clone()]), doc(vec![table(vec![row(vec![wide.clone(), cell("x")])])])] {
            plant(&store, &p.id, &p.entries[0], &bad);
            // The strict read (mirrors, search) is unchanged.
            assert!(store.read(&p.id).is_err());
            store.dirty.clear();
            let opened = store.load(&p.id).unwrap();
            assert_eq!(opened.entries[0].content, bad);
            assert!(store.dirty.is_empty(), "the strict mirror pass is not queued for a project that is not open");
            assert_eq!(fs::read(&backup).unwrap(), good_backup, "the last good session's backup is kept");
            let key = store.snapshot(&p.id, "Before repairing a table").unwrap();
            let kept = store.version(&p.id, &key, false).unwrap();
            assert_eq!(serde_json::to_value(&kept).unwrap(), serde_json::to_value(&opened).unwrap());
            // Saving it back as it is still refuses.
            let mut again = opened.clone();
            again.revision += 1;
            assert!(store.save(&again).is_err());
        }
        // Any other fault, alone or beside a bad table, refuses load and snapshot with today's message.
        let today = |content: Value| {
            plant(&store, &p.id, &p.entries[0], &content);
            let strict = store.read(&p.id).unwrap_err();
            assert_eq!(store.reader().load(&p.id).unwrap_err(), strict);
            assert_eq!(store.snapshot(&p.id, "Mine").unwrap_err(), strict);
            strict
        };
        assert!(today(doc(vec![ragged.clone(), serde_json::json!({"type":"video"})])).contains("same number"));
        assert!(today(doc(vec![serde_json::json!({"type":"video"})])).contains("Invalid rich text structure"));
        // A row with no cells: the grid rule speaks first today, and the row is still refused when tables are tolerated.
        assert!(today(doc(vec![table(vec![row(vec![]), row(vec![cell("a")])])])).contains("same number"));
        assert!(today(doc(vec![table(vec![])])).contains("Empty structural node"));
        let nested = serde_json::json!({"type":"tableCell","content":[{"type":"blockquote","content":[ragged.clone()]}]});
        assert!(today(doc(vec![table(vec![row(vec![nested])])])).contains("nested"));
        // A repaired table saves as the next revision; the original revision stays in Recovery history.
        plant(&store, &p.id, &p.entries[0], &doc(vec![ragged.clone()]));
        let mut fixed = store.load(&p.id).unwrap();
        fixed.revision += 1;
        fixed.entries[0].content = doc(vec![table(vec![row(vec![cell("a"), cell("b")]), row(vec![cell("c"), serde_json::json!({"type":"tableCell","content":[{"type":"paragraph"}]})])])]);
        // As storage.open sends it: the next revision, only the repaired section, based on the stored revision.
        store
            .save_changes(&Change { header: fixed.header(), entries: vec![fixed.entries[0].clone()], base_revision: Some(p.revision) })
            .unwrap();
        assert!(store.dirty.contains(&p.id), "the repaired project's portable copy is queued");
        assert!(store.read(&p.id).is_ok());
        let kept = store.version(&p.id, &p.revision.to_string(), true).unwrap();
        assert_eq!(kept.entries[0].content, doc(vec![ragged]));
    }
    /// E3: the read-back of a recovery must not replace the last good session's backup with what it has just written.
    #[test]
    fn a_plain_read_keeps_the_previous_session_backup_and_queues_no_mirror_pass() {
        let t = tempfile::tempdir().unwrap();
        let mut store = Store::new(t.path().into()).unwrap();
        let mut p = project();
        store.save(&p).unwrap();
        store.load(&p.id).unwrap();
        let backup = store.dir(&p.id).unwrap().join("previous-session.sqlite3");
        let before = fs::read(&backup).unwrap();
        p.revision += 1;
        p.title = "Changed since the last session".into();
        store.save(&p).unwrap();
        store.dirty.clear();
        assert_eq!(store.read_project(&p.id).unwrap(), Some(p.clone()));
        assert_eq!(fs::read(&backup).unwrap(), before, "the backup is unchanged");
        assert!(store.dirty.is_empty(), "no mirror pass is queued");

        // Not there is an answer; a project whose database is gone, or an id that is none, is still an error.
        assert_eq!(store.read_project(&Uuid::new_v4().to_string()).unwrap(), None);
        let broken = Uuid::new_v4().to_string();
        fs::create_dir(t.path().join(&broken)).unwrap();
        assert!(store.read_project(&broken).unwrap_err().contains("missing"));
        assert!(store.read_project("not-an-id").is_err());
        fs::write(store.dir(&p.id).unwrap().join("project.sqlite3"), b"not a database").unwrap();
        assert!(store.read_project(&p.id).is_err());
    }
    /// E3: a recovery compares what was sent with what comes back, so no number may shift on the way through SQLite.
    #[test]
    fn numbers_come_back_exactly_as_they_were_sent() {
        let t = tempfile::tempdir().unwrap();
        let mut store = Store::new(t.path().into()).unwrap();
        let mut p = project();
        let sent = [0.30000000000000004, 96.10000000000001, 72.37795275590551, 123456789.12345679, 1e21];
        let text = format!("[{}]", sent.map(|n| n.to_string()).join(","));
        p.extra.insert("numbers".into(), serde_json::from_str(&text).unwrap());
        store.save(&p).unwrap();
        let back = store.read_project(&p.id).unwrap().unwrap().extra["numbers"].clone();
        let back: Vec<f64> = back.as_array().unwrap().iter().map(|n| n.as_f64().unwrap()).collect();
        assert_eq!(back, sent);
    }
    #[test]
    fn extended_project_metadata_survives_save_and_restart() {
        let t = tempfile::tempdir().unwrap();
        let mut store = Store::new(t.path().into()).unwrap();
        let mut p = project();
        p.extra.insert("research".into(), serde_json::json!({"sources":[],"notes":[],"footnotes":[{"id":"note-1","text":"Evidence"}]}));
        p.extra.insert("pageLayout".into(), serde_json::json!({"mode":"pages","paper":"letter","margin":96,"zoom":100}));
        p.extra.insert("sidebarOrder".into(), serde_json::json!(["research","manuscript"]));
        p.entries[0].extra.insert("tags".into(), serde_json::json!(["keep"]));
        p.entries[0].content = serde_json::json!({"type":"doc","content":[{"type":"paragraph","attrs":{"lineHeight":"2"},"content":[{"type":"text","text":"Evidence","marks":[{"type":"textFormat","attrs":{"fontFamily":"Arial","fontSize":"12pt"}}]},{"type":"footnoteReference","attrs":{"id":"note-1"}}]},{"type":"pageBreak"},{"type":"paragraph"}]});
        store.save(&p).unwrap();
        let mut fresh = Store::new(t.path().into()).unwrap();
        assert_eq!(fresh.load(&p.id).unwrap(), p);
    }
    #[test]
    fn chicago_source_fields_survive_save_snapshot_and_restart() {
        // tests/fixtures/chicago-source-fields.json: one source per kind with every new optional source detail filled in.
        let fixture: Value = serde_json::from_str(include_str!("../../tests/fixtures/chicago-source-fields.json")).unwrap();
        let research = fixture["research"].clone();
        assert!(research["zoteroVersion"].is_number(), "the fixture must carry zoteroVersion");
        let p: Project = serde_json::from_value(fixture.clone()).unwrap();
        let t = tempfile::tempdir().unwrap();
        let mut store = Store::new(t.path().into()).unwrap();
        store.save(&p).unwrap();
        assert_eq!(serde_json::to_value(store.load(&p.id).unwrap()).unwrap()["research"], research, "save and load");
        let named = store.snapshot(&p.id, "Chicago source fields").unwrap();
        assert_eq!(serde_json::to_value(store.version(&p.id, &named, false).unwrap()).unwrap()["research"], research, "snapshot");
        let mut fresh = Store::new(t.path().into()).unwrap();
        let reloaded = serde_json::to_value(fresh.load(&p.id).unwrap()).unwrap();
        assert_eq!(reloaded["research"], research, "restart");
        assert_eq!(reloaded, fixture, "the whole project comes back as it went in");
        // Control: the comparison is not vacuous.
        let mut dropped = reloaded.clone();
        dropped["research"]["sources"][0].as_object_mut().unwrap().remove("originalDate");
        assert_ne!(dropped["research"], research);
    }
    #[test]
    fn apa_choice_and_narrative_flag_survive_save_snapshot_and_restart() {
        // AP-1: research.citationStyle and a footnote's narrative flag are optional additive data inside the opaque research map.
        let t = tempfile::tempdir().unwrap();
        let mut store = Store::new(t.path().into()).unwrap();
        let mut p = project();
        let research = serde_json::json!({
            "sources": [],
            "notes": [],
            "footnotes": [{"id": "note-1", "text": "", "sourceId": "s1", "locator": "104", "narrative": true}],
            "citationStyle": "apa"
        });
        p.extra.insert("research".into(), research.clone());
        store.save(&p).unwrap();
        let named = store.snapshot(&p.id, "APA choice").unwrap();
        // Save a later revision that drops the choice; the snapshot must still hold it.
        let mut later = p.clone();
        later.revision += 1;
        later.extra.insert("research".into(), serde_json::json!({"sources": [], "notes": [], "footnotes": []}));
        store.save(&later).unwrap();
        let old = serde_json::to_value(store.version(&p.id, &named, false).unwrap()).unwrap();
        assert_eq!(old["research"], research, "snapshot read back");
        assert_eq!(old["research"]["citationStyle"], "apa");
        assert_eq!(old["research"]["footnotes"][0]["narrative"], true);
        // Restoring is the app's own step: it saves the snapshot's project as the next revision.
        let mut restored: Project = serde_json::from_value(old).unwrap();
        restored.revision = later.revision + 1;
        store.save(&restored).unwrap();
        let mut fresh = Store::new(t.path().into()).unwrap();
        let reloaded = serde_json::to_value(fresh.load(&p.id).unwrap()).unwrap();
        assert_eq!(reloaded["research"], research, "restart after restore");
        assert_eq!(reloaded["research"]["citationStyle"], "apa");
        assert_eq!(reloaded["research"]["footnotes"][0]["narrative"], true);
        // Control: the comparison is not vacuous.
        let mut dropped = reloaded.clone();
        dropped["research"].as_object_mut().unwrap().remove("citationStyle");
        assert_ne!(dropped["research"], research);
    }
    #[test]
    fn apa_move_record_survives_save_snapshot_and_restart() {
        // AP-24: a footnote's apaMove record (what the switch to APA moved) is optional additive data inside the opaque research map.
        let t = tempfile::tempdir().unwrap();
        let mut store = Store::new(t.path().into()).unwrap();
        let mut p = project();
        let research = serde_json::json!({
            "sources": [{"id": "s1", "kind": "book", "title": "Coastal Methods", "authors": ["Tunde Okafor"]}],
            "notes": [],
            "footnotes": [{"id": "note-1", "text": "", "sourceId": "s1", "apaMove": {"punctuation": ".", "quote": "\u{201d}", "space": true, "marks": 1}}],
            "citationStyle": "apa"
        });
        p.extra.insert("research".into(), research.clone());
        store.save(&p).unwrap();
        let named = store.snapshot(&p.id, "Before switching citation style").unwrap();
        // A later revision without the record (switched back); the snapshot must still hold it.
        let mut later = p.clone();
        later.revision += 1;
        later.extra.insert("research".into(), serde_json::json!({"sources": [], "notes": [], "footnotes": [{"id": "note-1", "text": "", "sourceId": "s1"}]}));
        store.save(&later).unwrap();
        let old = serde_json::to_value(store.version(&p.id, &named, false).unwrap()).unwrap();
        assert_eq!(old["research"], research, "snapshot read back");
        let mut restored: Project = serde_json::from_value(old).unwrap();
        restored.revision = later.revision + 1;
        store.save(&restored).unwrap();
        let mut fresh = Store::new(t.path().into()).unwrap();
        let reloaded = serde_json::to_value(fresh.load(&p.id).unwrap()).unwrap();
        assert_eq!(reloaded["research"], research, "restart after restore");
        assert_eq!(reloaded["research"]["footnotes"][0]["apaMove"]["quote"], "\u{201d}");
        // Control: the comparison is not vacuous.
        let mut dropped = reloaded.clone();
        dropped["research"]["footnotes"][0].as_object_mut().unwrap().remove("apaMove");
        assert_ne!(dropped["research"], research);
    }
    #[test]
    fn list_counts_words_and_sections_from_the_manuscript_entries() {
        let t = tempfile::tempdir().unwrap();
        let mut store = Store::new(t.path().into()).unwrap();
        let mut p = project();
        // Same sample text and same answer (5) as `words()` in src/projectCounts.test.ts;
        // the non-breaking space and the ideographic space separate words in both.
        p.entries[0].text = "  one two\u{a0}three\n\nfour\u{3000}five  ".into();
        let second = section("alpha beta");
        p.order.push(second.id.clone());
        p.entries.push(second);
        let mut note = section("not counted at all");
        note.kind = "fragment".into();
        p.entries.push(note);
        store.save(&p).unwrap();
        let listed = store.list().unwrap();
        let s = &listed.projects[0];
        assert_eq!((s.word_count, s.section_count), (Some(7), Some(2)));
        let json = serde_json::to_value(s).unwrap();
        assert_eq!((json["wordCount"].as_u64(), json["sectionCount"].as_u64()), (Some(7), Some(2)));
        assert!(listed.damaged.is_empty());
    }
    #[test]
    fn list_counts_zero_for_a_project_with_no_sections() {
        let t = tempfile::tempdir().unwrap();
        let mut store = Store::new(t.path().into()).unwrap();
        let mut p = project();
        p.order.clear();
        p.entries[0].kind = "fragment".into();
        p.entries[0].text = "only a fragment".into();
        store.save(&p).unwrap();
        let s = &store.list().unwrap().projects[0];
        assert_eq!((s.word_count, s.section_count), (Some(0), Some(0)));
    }
    #[test]
    fn sparse_metadata_survives_history_mirrors_and_restart() {
        let t = tempfile::tempdir().unwrap();
        let mut store = Store::new(t.path().into()).unwrap();
        let mut p = project();
        let second = section("Unchanged entry.");
        p.order.push(second.id.clone());
        p.entries.push(second);
        p.extra.insert(
            "research".into(),
            serde_json::json!({
                "sources":[{"id":"source-1","kind":"chapter","title":"Field notes",
                    "authors":["Coastal Research Council"],
                    "creators":[{"role":"author","literal":"Coastal Research Council"}],
                    "edition":"2","container":"Methods","publishedDate":"2024-05-02",
                    "manualFull":"Council, exact note!","manualShort":"Council, notes!",
                    "manualBibliography":"Council. Exact bibliography!",
                    "cslData":{"type":"chapter","custom":{"nested":["保留",17]},
                        "__proto__":{"safe":"data"},"constructor":"raw"}}],
                "notes":[{"id":"note-1","text":"Keep this note"}],
                "footnotes":[{"id":"footnote-1","text":"Keep this footnote"}]
            }),
        );
        p.extra.insert(
            "annotations".into(),
            serde_json::json!([{
                "id":"comment-1",
                "entryId":p.entries[0].id.clone(),
                "quote":"this",
                "text":"Resolve later",
                "resolved":false,
                "createdAt":"2026-10-20T12:00:00.000Z",
                "kind":"comment",
                "anchor":{
                    "version":1,
                    "from":6,
                    "to":10,
                    "entryRevision":8,
                    "prefix":"Keep ",
                    "suffix":".",
                    "status":"attached"
                },
                "futureCommentMetadata":{"color":"blue","pinned":true}
            }]),
        );
        p.extra.insert(
            "futureProjectMetadata".into(),
            serde_json::json!({"edition":2,"preserve":{"unknown":true}}),
        );
        p.extra.insert(
            "documentSettings".into(),
            serde_json::json!({"fontFamily":"serif","fontSize":12,"lineSpacing":2}),
        );
        p.extra.insert(
            "pageLayout".into(),
            serde_json::json!({"mode":"pages","paper":"letter","margin":96,"zoom":100}),
        );
        p.extra.insert("goals".into(), serde_json::json!({
            "dailyWords":500,"scope":"manuscript","dayMode":"local",
            "futureGoalMetadata":{"preserve":true}
        }));
        p.extra.insert(
            "sidebarOrder".into(),
            serde_json::json!(["research","manuscript","comments"]),
        );
        p.extra.insert(
            "sidebarHidden".into(),
            serde_json::json!(["comments"]),
        );
        // HS9: custom top-level sections and an entry's section round-trip as additive metadata.
        p.extra.insert("groups".into(), serde_json::json!([{"id":"g1","title":"Part two","colour":"purple"}]));
        p.extra.insert("groupTitles".into(), serde_json::json!({"manuscript":"Chapters"}));
        // T12: per-project built-in header colours are additive metadata too.
        p.extra.insert("headerColours".into(), serde_json::json!({"fragments":"purple"}));
        p.entries[0].extra.insert("group".into(), serde_json::json!("g1"));
        p.entries[0]
            .extra
            .insert("tags".into(), serde_json::json!(["source-alpha"]));
        p.entries[0]
            .extra
            .insert("contentRevision".into(), serde_json::json!(8));
        p.entries[0].extra.insert(
            "futureEntryMetadata".into(),
            serde_json::json!({"reviewState":"queued","custom":17}),
        );
        p.entries[1].extra.insert(
            "synopsis".into(),
            serde_json::json!("This unchanged entry retains its own metadata."),
        );
        store.save(&p).unwrap();
        let first = p.clone();

        // Only one entry is sent on the next revision; unchanged entry metadata
        // and all project metadata must be rebuilt from their saved rows.
        p.revision += 1;
        p.extra["goals"] = serde_json::json!({
            "dailyWords":750,"deadline":"2026-12-31",
            "scope":"manuscript-and-fragments","dayMode":"utc",
            "futureGoalMetadata":{"preserve":true}
        });
        p.entries[0]
            .extra
            .insert("tags".into(), serde_json::json!(["source-alpha", "revised"]));
        store
            .save_changes(&Change {
                header: p.header(),
                entries: vec![p.entries[0].clone()],
                base_revision: Some(first.revision),
            })
            .unwrap();
        assert_eq!(store.read(&p.id).unwrap(), p);
        assert_eq!(
            store.version(&p.id, &first.revision.to_string(), true).unwrap(),
            first
        );

        let (store, mirrored) = mirror(store, &p.id);
        mirrored.unwrap();
        let mirror: Project = serde_json::from_slice(
            &fs::read(t.path().join(&p.id).join("project.json")).unwrap(),
        )
        .unwrap();
        assert_eq!(mirror, p);
        drop(store);

        let mut reopened = Store::new(t.path().into()).unwrap();
        assert_eq!(reopened.load(&p.id).unwrap(), p);
        assert_eq!(
            reopened
                .version(&p.id, &first.revision.to_string(), true)
                .unwrap(),
            first
        );
    }

    // D2 synthetic project: tests/fixtures/beta-synthetic-project.json is the single source for the
    // TypeScript tests, this store test and the native harness (scripts/native-reliability.py).
    fn beta_fixture() -> Value {
        serde_json::from_str(include_str!("../../tests/fixtures/beta-synthetic-project.json")).unwrap()
    }
    /// The next revision after one fixture edit: a replaced entry body or patched research sources.
    fn beta_edit(project: &Value, edit: &Value) -> Value {
        let mut next = project.clone();
        next["revision"] = (project["revision"].as_i64().unwrap() + 1).into();
        next["updatedAt"] = edit["updatedAt"].clone();
        if let Some(entry_id) = edit["entryId"].as_str() {
            let entry = next["entries"].as_array_mut().unwrap().iter_mut().find(|e| e["id"] == entry_id).unwrap();
            for (key, value) in edit["entry"].as_object().unwrap() {
                entry[key] = value.clone();
            }
        }
        for patch in edit["sources"].as_array().into_iter().flatten() {
            let source = next["research"]["sources"].as_array_mut().unwrap().iter_mut().find(|s| s["id"] == patch["id"]).unwrap();
            for (key, value) in patch["set"].as_object().unwrap() {
                source[key] = value.clone();
            }
        }
        next
    }
    fn beta_change(project: &Value, changed: &[&str], base: Option<i64>) -> Change {
        let p: Project = serde_json::from_value(project.clone()).unwrap();
        Change {
            header: p.header(),
            entries: p.entries.iter().filter(|e| changed.contains(&e.id.as_str())).cloned().collect(),
            base_revision: base,
        }
    }
    fn beta_uploads(fixture: &Value, names: &[&str]) -> Vec<AssetUpload> {
        fixture["assets"].as_array().unwrap().iter()
            .filter(|a| names.contains(&a["name"].as_str().unwrap()))
            .map(|a| serde_json::from_value(a.clone()).unwrap())
            .collect()
    }
    #[test]
    fn beta_synthetic_project_survives_every_store_route() {
        let fixture = beta_fixture();
        let s1 = fixture["initial"].clone();
        let id = s1["id"].as_str().unwrap().to_string();
        let ids = &fixture["ids"];
        let (sec1, sec2, frag) = (ids["sec1"].as_str().unwrap(), ids["sec2"].as_str().unwrap(), ids["frag"].as_str().unwrap());
        let edits = &fixture["edits"];
        let t = tempfile::tempdir().unwrap();
        let mut s = Store::new(t.path().into()).unwrap();
        let canon = |p: Project| serde_json::to_value(p).unwrap();

        // Both referenced images travel with the new project in one transaction.
        s.create_project_with_assets(&beta_change(&s1, &[sec1, sec2, frag], None), &beta_uploads(&fixture, &["png-section-drawing", "jpeg-sherd"])).unwrap();
        assert_eq!(canon(s.read(&id).unwrap()), s1, "creation must store the whole fixture");

        // One changed entry through an incremental save, then history, snapshots and restore.
        let s2 = beta_edit(&s1, &edits["incremental"]);
        s.save_changes(&beta_change(&s2, &[sec2], Some(1))).unwrap();
        assert_eq!(canon(s.read(&id).unwrap()), s2);
        assert_eq!(canon(s.version(&id, "1", true).unwrap()), s1, "history row for the prior revision");
        let named = s.snapshot(&id, "Beta snapshot A").unwrap();
        assert_eq!(canon(s.version(&id, &named, false).unwrap()), s2);
        let s3 = beta_edit(&s2, &edits["second"]);
        s.save_changes(&beta_change(&s3, &[sec2], Some(2))).unwrap();
        let safety = s.snapshot(&id, "Before restoring Beta snapshot A").unwrap();
        assert_eq!(canon(s.version(&id, &safety, false).unwrap()), s3, "the safety copy is the complete pre-restore project");
        let mut restored = s2.clone();
        restored["revision"] = 4.into();
        restored["updatedAt"] = edits["restore"]["updatedAt"].clone();
        s.save_changes(&beta_change(&restored, &[sec2], Some(3))).unwrap();
        assert_eq!(canon(s.read(&id).unwrap()), restored);

        // Portable copies: project.json equals SQLite and each referenced image lands byte-exact.
        let (mut s, mirrored) = mirror(s, &id);
        mirrored.unwrap();
        let dir = t.path().join(&id);
        let json: Value = serde_json::from_slice(&fs::read(dir.join("project.json")).unwrap()).unwrap();
        assert_eq!(json, restored);
        let attachment = |name: &str| {
            let a = fixture["assets"].as_array().unwrap().iter().find(|a| a["name"] == name).unwrap();
            let ext = crate::assets::extension(a["meta"]["mime"].as_str().unwrap());
            (a["id"].as_str().unwrap().to_string(), dir.join("attachments").join(format!("{}.{ext}", a["id"].as_str().unwrap())))
        };
        for name in ["png-section-drawing", "jpeg-sherd"] {
            let (asset_id, path) = attachment(name);
            assert_eq!(crate::assets::tests::id_of(&fs::read(path).unwrap()), asset_id, "{name} attachment hash");
        }
        assert!(!attachment("png-late").1.exists(), "an unreferenced image has no attachment yet");

        // An image staged first and referenced by a later edit reaches the attachments on the next pass.
        let late = beta_uploads(&fixture, &["png-late"]);
        s.stage_assets(&id, &late).unwrap();
        assert_eq!(canon(s.read(&id).unwrap()), restored, "staging alone must not change the project");
        let finished = beta_edit(&restored, &edits["lateImage"]);
        s.save_changes(&beta_change(&finished, &[sec2], Some(4))).unwrap();
        let (_, mirrored) = mirror(s, &id);
        mirrored.unwrap();
        let (late_id, late_path) = attachment("png-late");
        assert_eq!(crate::assets::tests::id_of(&fs::read(late_path).unwrap()), late_id);

        // A fresh process sees the identical canonical project.
        let mut reopened = Store::new(t.path().into()).unwrap();
        let loaded = canon(reopened.load(&id).unwrap());
        assert_eq!(loaded, finished);
        let json: Value = serde_json::from_slice(&fs::read(dir.join("project.json")).unwrap()).unwrap();
        assert_eq!(json, finished);

        // Optional: keep this real store output so scripts/native-reliability.py's disk readers can be
        // checked against it without a WebView (see docs/agent-work/2026-10-24-team-reconciliation/wp11-matrix.md).
        if let Ok(target) = std::env::var("FOLIO_BETA_DUMP_DIR") {
            fn copy_tree(from: &Path, to: &Path) {
                fs::create_dir_all(to).unwrap();
                for item in fs::read_dir(from).unwrap() {
                    let item = item.unwrap();
                    if item.path().is_dir() {
                        copy_tree(&item.path(), &to.join(item.file_name()));
                    } else {
                        fs::copy(item.path(), to.join(item.file_name())).unwrap();
                    }
                }
            }
            copy_tree(&dir, &Path::new(&target).join("projects").join(&id));
        }

        // Controls: the comparison is not vacuous, and the native payload contract is camelCase with UUID ids.
        let mut dropped = finished.clone();
        dropped.as_object_mut().unwrap().remove("goals");
        assert_ne!(dropped, loaded, "a dropped project field must be visible");
        let mut dropped = finished.clone();
        dropped["entries"][0].as_object_mut().unwrap().remove("tags");
        assert_ne!(dropped, loaded, "a dropped entry field must be visible");
        let snake = serde_json::json!({"header": {"id": id, "title": "x", "created_at": "a", "updated_at": "b", "revision": 2, "order": [], "entry_ids": []}, "entries": [], "base_revision": 1});
        assert!(serde_json::from_value::<Change>(snake).is_err(), "snake_case save payloads must be rejected");
        let mut not_uuid = beta_change(&finished, &[sec2], None).entries.remove(0);
        not_uuid.id = "sec-beta-1".into();
        assert!(validate_entry(&not_uuid).is_err(), "entry ids must be UUIDs");
    }
    #[cfg(target_os = "macos")]
    #[test]
    fn macos_database_connections_enable_fullfsync_and_checkpoint_fullfsync() {
        let t = tempfile::tempdir().unwrap();
        let mut store = Store::new(t.path().into()).unwrap();
        let p = project();
        store.save(&p).unwrap();
        let db = store.connect(&p.id, false).unwrap();
        let journal_mode: String = db
            .pragma_query_value(None, "journal_mode", |r| r.get(0))
            .unwrap();
        let synchronous: i64 = db
            .pragma_query_value(None, "synchronous", |r| r.get(0))
            .unwrap();
        let fullfsync: i64 = db
            .pragma_query_value(None, "fullfsync", |r| r.get(0))
            .unwrap();
        let checkpoint_fullfsync: i64 = db
            .pragma_query_value(None, "checkpoint_fullfsync", |r| r.get(0))
            .unwrap();
        assert_eq!(journal_mode.to_ascii_lowercase(), "wal");
        assert_eq!(synchronous, 2, "SQLite FULL mode must remain enabled");
        assert_eq!(fullfsync, 1, "macOS FULL sync should request F_FULLFSYNC");
        assert_eq!(
            checkpoint_fullfsync, 1,
            "macOS WAL checkpoints should request F_FULLFSYNC"
        );
    }
    /// `cargo test --release --locked --manifest-path src-tauri/Cargo.toml bench_save_100k_active_entry_100_saves -- --ignored --nocapture`
    #[test]
    #[ignore]
    fn bench_save_100k_active_entry_100_saves() {
        let t = tempfile::tempdir().unwrap();
        let mut s = Store::new(t.path().into()).unwrap();
        let mut p = project();
        let text = "word ".repeat(100_000);
        p.entries[0].text = text.clone();
        p.entries[0].content = serde_json::json!({
            "type":"doc",
            "content":[{"type":"paragraph","content":[{"type":"text","text":text}]}]
        });
        s.save(&p).unwrap();
        let mut samples = Vec::with_capacity(100);
        for _ in 0..100 {
            let start = std::time::Instant::now();
            p.revision += 1;
            p.entries[0].text.push('x');
            let current_text = p.entries[0].text.clone();
            p.entries[0].content["content"][0]["content"][0]["text"] = current_text.into();
            s.save_changes(&Change {
                header: p.header(),
                entries: vec![p.entries[0].clone()],
                base_revision: Some(p.revision - 1),
            })
            .unwrap();
            samples.push(start.elapsed().as_secs_f64() * 1000.0);
        }
        samples.sort_by(f64::total_cmp);
        let p95 = samples[((samples.len() as f64 * 0.95).ceil() as usize) - 1];
        let median = samples[samples.len() / 2];
        println!("BENCH active-entry delta save (100k words, 100 saves): median={median:.2} ms p95={p95:.2} ms");
        assert!(p95 <= 150.0, "100k-word active-entry delta-save p95 {p95:.2} ms exceeds 150 ms");
        let start = std::time::Instant::now();
        let (s, mirrored) = mirror(s, &p.id);
        mirrored.unwrap();
        let pass = start.elapsed().as_secs_f64() * 1000.0;
        println!("BENCH background mirror pass (project.json + 2 text files): {pass:.2} ms");
        let start = std::time::Instant::now();
        s.read(&p.id).unwrap();
        let read = start.elapsed().as_secs_f64() * 1000.0;
        println!("BENCH read (rebuild from entries): {read:.2} ms");
    }
    /// MY06: fields Rust does not know by name must survive every path a project takes.
    fn owner_fields(entry_id: &str) -> serde_json::Map<String, Value> {
        let v = serde_json::json!({
            "originId": "origin-1",
            "annotations": [{
                "id": "comment-1", "entryId": entry_id, "quote": "this", "text": "Resolve later",
                "resolved": false, "createdAt": "2026-10-20T12:00:00.000Z", "kind": "comment",
                "anchor": {"version": 1, "from": 6, "to": 6, "entryRevision": 8,
                    "prefix": "Keep ", "suffix": ".", "status": "detached", "lost": true}
            }],
            "settings": {"theme.accent": "#336699", "goal.words": 500, "nested": {"a": [1, 2, {"b": null}]}},
            "bottomOrder": ["history", "read", "comments", "settings"],
            "documentSettings": {
                "font": "Georgia", "margins": {"top": 1, "right": 1.25, "bottom": 1, "left": 1.25},
                "pageFooterText": "Draft", "pageNumberStyle": "n-of-total", "frontMatterEnd": "abc",
                "notes": "end", "noteNumbering": "per-section", "toc": true, "hyphenate": true,
                "paragraphLook": "space"
            },
            "pageLayout": {"paper": "legal", "margins": {"top": 0.5, "right": 0.5, "bottom": 0.5, "left": 0.5}, "lineLength": 66.5}
        });
        v.as_object().unwrap().clone()
    }
    #[test]
    fn owner_fields_survive_save_load_snapshot_history_and_the_mirror() {
        let t = tempfile::tempdir().unwrap();
        let mut s = Store::new(t.path().into()).unwrap();
        let mut p = project();
        p.extra = owner_fields(&p.order[0]);
        s.save(&p).unwrap();
        assert_eq!(s.read(&p.id).unwrap().extra, owner_fields(&p.order[0]));
        assert_eq!(s.load(&p.id).unwrap(), p);
        let key = s.snapshot(&p.id, "Before").unwrap();
        assert_eq!(s.version(&p.id, &key, false).unwrap().extra, owner_fields(&p.order[0]));
        p.revision += 1;
        p.entries[0].text = "Changed".into();
        s.save(&p).unwrap();
        let history = s.versions(&p.id, true).unwrap();
        assert!(!history.is_empty());
        for v in &history {
            assert_eq!(s.version(&p.id, &v.id, true).unwrap().extra, owner_fields(&p.order[0]));
        }
        let (_, done) = mirror(s, &p.id);
        done.unwrap();
        let mirrored: Project =
            serde_json::from_slice(&fs::read(t.path().join(&p.id).join("project.json")).unwrap()).unwrap();
        assert_eq!(mirrored, p);
        let raw: Value =
            serde_json::from_slice(&fs::read(t.path().join(&p.id).join("project.json")).unwrap()).unwrap();
        assert_eq!(raw["pageLayout"]["paper"], "legal");
        assert_eq!(raw["documentSettings"]["paragraphLook"], "space");
        assert_eq!(raw["bottomOrder"][0], "history");
    }
    #[test]
    fn owner_fields_survive_an_incremental_save_and_a_restart() {
        let t = tempfile::tempdir().unwrap();
        let mut s = Store::new(t.path().into()).unwrap();
        let mut p = project();
        p.extra = owner_fields(&p.order[0]);
        s.save(&p).unwrap();
        let mut next = p.clone();
        next.revision += 1;
        next.extra.insert("originId".into(), serde_json::json!("origin-2"));
        next.extra
            .insert("bottomOrder".into(), serde_json::json!(["settings", "history"]));
        next.entries.push(section("More"));
        next.order.push(next.entries[1].id.clone());
        s.save_changes(&Change {
            header: next.header(),
            entries: vec![next.entries[1].clone()],
            base_revision: Some(p.revision),
        })
        .unwrap();
        drop(s);
        let mut again = Store::new(t.path().into()).unwrap();
        let loaded = again.load(&p.id).unwrap();
        assert_eq!(loaded.extra["bottomOrder"], serde_json::json!(["settings", "history"]));
        assert_eq!(loaded.extra["pageLayout"]["paper"], "legal");
        assert_eq!(loaded.extra["documentSettings"], owner_fields(&p.order[0])["documentSettings"]);
        assert_eq!(loaded.extra["settings"], owner_fields(&p.order[0])["settings"]);
        assert_eq!(loaded.extra["originId"], "origin-2");
        assert_eq!(
            loaded.extra["annotations"][0]["anchor"],
            serde_json::json!({
                "version": 1, "from": 6, "to": 6, "entryRevision": 8,
                "prefix": "Keep ", "suffix": ".", "status": "detached", "lost": true
            })
        );
        assert_eq!(loaded.extra, next.extra);
        assert_eq!(serde_json::to_value(&loaded).unwrap()["originId"], "origin-2");
    }
    /// PV-6: `research.highlights` (two PDF highlight records) rides in the header's flattened `extra`
    /// map, so it must come back unchanged from every native save path.
    fn research_with_highlights() -> Value {
        let highlight = |id: &str, page: i64, start: i64, end: i64, text: &str| {
            serde_json::json!({
                "id": id, "v": 1, "assetId": "a".repeat(64), "holderId": "source-1",
                "page": page, "start": start, "end": end, "text": text,
                "before": "the words before ", "after": " and the words after",
                "rects": [[0.1, 0.2, 0.3, 0.02], [0.1, 0.22, 0.25, 0.02]],
                "createdAt": "2026-12-11T10:00:00.000Z"
            })
        };
        serde_json::json!({
            "sources": [], "notes": [], "footnotes": [],
            "highlights": [highlight("h1", 0, 4, 19, "a marked phrase"), highlight("h2", 3, 120, 141, "a second marked line")]
        })
    }
    #[test]
    fn highlights_survive_save_load_snapshot_and_incremental_save() {
        let t = tempfile::tempdir().unwrap();
        let mut s = Store::new(t.path().into()).unwrap();
        let mut p = project();
        p.extra.insert("research".into(), research_with_highlights());
        // Full save, then read and load.
        s.save(&p).unwrap();
        assert_eq!(s.read(&p.id).unwrap().extra["research"], research_with_highlights());
        assert_eq!(s.load(&p.id).unwrap().extra["research"]["highlights"], research_with_highlights()["highlights"]);
        // A named snapshot.
        let key = s.snapshot(&p.id, "With highlights").unwrap();
        assert_eq!(s.version(&p.id, &key, false).unwrap().extra["research"], research_with_highlights());
        // A second full save puts revision 1 into the automatic history; every history version has them.
        p.revision += 1;
        p.entries[0].text = "Changed".into();
        s.save(&p).unwrap();
        let history = s.versions(&p.id, true).unwrap();
        assert!(!history.is_empty());
        for v in &history {
            assert_eq!(s.version(&p.id, &v.id, true).unwrap().extra["research"], research_with_highlights());
        }
        // The portable project.json mirror.
        let (mut s, done) = mirror(s, &p.id);
        done.unwrap();
        let raw: Value = serde_json::from_slice(&fs::read(t.path().join(&p.id).join("project.json")).unwrap()).unwrap();
        assert_eq!(raw["research"], research_with_highlights());
        // An incremental save whose header keeps its `extra` unchanged, then a restart.
        let mut next = p.clone();
        next.revision += 1;
        next.entries.push(section("More"));
        next.order.push(next.entries[1].id.clone());
        s.save_changes(&Change {
            header: next.header(),
            entries: vec![next.entries[1].clone()],
            base_revision: Some(p.revision),
        })
        .unwrap();
        drop(s);
        let mut again = Store::new(t.path().into()).unwrap();
        assert_eq!(again.load(&p.id).unwrap().extra["research"], research_with_highlights());
        assert_eq!(again.load(&p.id).unwrap().entries.len(), 2);
        // Control: the comparison is not vacuous; a research object that lost its highlights would differ.
        let mut dropped = research_with_highlights();
        dropped.as_object_mut().unwrap().remove("highlights");
        assert_ne!(dropped, again.load(&p.id).unwrap().extra["research"]);
    }
    #[test]
    fn library_properties_and_values_round_trip_byte_for_byte() {
        let t = tempfile::tempdir().unwrap();
        let s = Store::new(t.path().into()).unwrap();
        let text = r#"{"version":1,"folders":[],"placement":{},"order":{},"pins":[],"properties":[{"id":"p1","name":"Status","kind":"choice","options":["Draft","Done"]},{"id":"p2","name":"Tags","kind":"tags"}],"values":{"11111111-1111-4111-8111-111111111111":{"p1":"Draft","p2":["a","b"]}}}"#;
        s.write_library(text).unwrap();
        assert_eq!(s.read_library().unwrap().as_deref(), Some(text));
        let raw: Value = serde_json::from_str(&s.read_library().unwrap().unwrap()).unwrap();
        assert_eq!(raw["properties"][0]["options"][1], "Done");
        assert_eq!(raw["values"]["11111111-1111-4111-8111-111111111111"]["p2"][1], "b");
    }
    #[test]
    fn read_only_connection_reads_and_cannot_write() {
        let t = tempfile::tempdir().unwrap();
        let mut s = Store::new(t.path().into()).unwrap();
        let p = project();
        s.save(&p).unwrap();
        let db = s.read_only(&p.id).unwrap();
        let n: i64 = db.query_row("SELECT count(*) FROM sqlite_master", [], |r| r.get(0)).unwrap();
        assert!(n > 0);
        assert!(db.execute("CREATE TABLE nope (x)", []).is_err());
        assert!(s.read_only(&Uuid::new_v4().to_string()).is_err());
    }

    // ---- a complete project file (card O9) ----
    fn file_of(bytes: &[u8]) -> Asset {
        assets::verify_bytes(&crate::assets::tests::id_of(bytes), &crate::assets::tests::meta_of(bytes), bytes.to_vec()).unwrap()
    }
    fn with_research(p: &mut Project, pdf: &str, page: &str) {
        p.extra.insert("research".into(), serde_json::json!({"sources":[{"pdf":{"assetId":pdf},"snapshot":{"assetId":page}}]}));
    }
    /// A project with a picture in its text, and one saved version that alone uses a source PDF and a saved page.
    fn carried() -> (Project, Project, Vec<Vec<u8>>) {
        let files = vec![
            crate::assets::tests::png(2, 3),
            crate::assets::tests::pdf("1 0 obj <<>> endobj"),
            b"<html><body>A saved page.</body></html>".to_vec(),
        ];
        let mut p = with_image(project(), &crate::assets::tests::id_of(&files[0]));
        p.revision = 1;
        let other = section("A second part.");
        p.order.push(other.id.clone());
        p.entries.push(other);
        let mut old = p.clone();
        old.title = "As it was".into();
        with_research(&mut old, &crate::assets::tests::id_of(&files[1]), &crate::assets::tests::id_of(&files[2]));
        (p, old, files)
    }
    fn version_of(name: &str, p: &Project) -> ImportedVersion {
        ImportedVersion { key: Uuid::new_v4().to_string(), name: name.into(), created_at: format!("2026-01-0{}T10:00:00.5Z", name.len() % 9 + 1), project: p.clone() }
    }
    fn bundle(mode: ImportMode, p: &Project, versions: Vec<ImportedVersion>, files: &[Vec<u8>]) -> ImportBundle {
        ImportBundle {
            mode,
            change: Change { header: p.header(), entries: p.entries.clone(), base_revision: None },
            versions,
            assets: files.iter().map(|b| file_of(b)).collect(),
            allowed_missing: vec![],
        }
    }
    /// Every row the project's database holds, to show that a refused import left it alone.
    fn dump(s: &Store, id: &str) -> Vec<String> {
        let db = s.connect(id, false).unwrap();
        let mut out = vec![];
        for query in [
            "SELECT id||'|'||revision||'|'||data FROM project",
            "SELECT id||'|'||kind||'|'||data FROM entries ORDER BY id",
            "SELECT revision||'|'||header FROM history ORDER BY revision",
            "SELECT revision||'|'||entry_id||'|'||blob FROM history_entries ORDER BY revision,entry_id",
            "SELECT id||'|'||data FROM history_blobs ORDER BY id",
            "SELECT id||'|'||name||'|'||created_at||'|'||data FROM snapshots ORDER BY id",
            "SELECT id||'|'||mime FROM assets ORDER BY id",
        ] {
            let mut q = db.prepare(query).unwrap();
            out.push(query.to_string());
            out.extend(q.query_map([], |r| r.get::<_, String>(0)).unwrap().map(|r| r.unwrap()));
        }
        out
    }
    #[test]
    fn import_complete_creates_a_project_that_a_new_store_loads_whole() {
        let t = tempfile::tempdir().unwrap();
        let mut s = Store::new(t.path().into()).unwrap();
        let (p, old, files) = carried();
        let fragment = { let mut f = section("A spare paragraph."); f.kind = "fragment".into(); f };
        let mut p = p;
        p.entries.push(fragment);
        let versions = vec![version_of("First", &old), version_of("Second draft", &p)];
        s.import_complete(bundle(ImportMode::Create, &p, versions.clone(), &files)).unwrap();
        drop(s);
        let mut s = Store::new(t.path().into()).unwrap();
        assert_eq!(s.load(&p.id).unwrap(), p);
        assert_eq!(s.list().unwrap().projects.len(), 1);
        let kept = s.versions(&p.id, false).unwrap();
        assert_eq!(kept.iter().map(|v| (v.name.clone(), v.created_at.clone())).collect::<Vec<_>>(),
            versions.iter().map(|v| (v.name.clone(), v.created_at.clone())).collect::<Vec<_>>());
        for v in &versions {
            let loaded = s.version(&p.id, &v.key, false).unwrap();
            assert_eq!(loaded, v.project);
            assert_eq!(loaded.id, p.id);
            assert!(t.path().join(&p.id).join("snapshots").join(format!("{}.json", v.key)).is_file());
        }
        // The picture of the current text, and the PDF and saved page only a version uses.
        for bytes in &files {
            assert_eq!(&s.read_asset(&p.id, &crate::assets::tests::id_of(bytes)).unwrap(), bytes);
        }
    }
    #[test]
    fn import_complete_refuses_what_it_cannot_write_whole_and_makes_nothing() {
        let t = tempfile::tempdir().unwrap();
        let mut s = Store::new(t.path().into()).unwrap();
        let (p, old, files) = carried();
        let nothing = |t: &tempfile::TempDir| assert_eq!(fs::read_dir(t.path()).unwrap().count(), 0, "nothing may be left");
        let pdf = crate::assets::tests::id_of(&files[1]);
        let without_pdf = vec![files[0].clone(), files[2].clone()];

        let refused = s.import_complete(bundle(ImportMode::Create, &p, vec![version_of("First", &old)], &without_pdf)).unwrap_err();
        assert!(refused.contains("missing 1 file it needs") && refused.contains(&pdf[..8]), "{refused}");
        nothing(&t);

        // A picture is never allowed to be missing, whatever the file says.
        let mut lied = bundle(ImportMode::Create, &p, vec![], &[]);
        lied.allowed_missing = vec![crate::assets::tests::id_of(&files[0])];
        assert!(s.import_complete(lied).unwrap_err().contains("missing 1 file"));
        nothing(&t);

        let mut twice = bundle(ImportMode::Create, &p, vec![version_of("First", &old), version_of("Second", &old)], &files);
        twice.versions[1].key = twice.versions[0].key.clone();
        assert!(s.import_complete(twice).unwrap_err().contains("saved version"));
        nothing(&t);

        let mut foreign = bundle(ImportMode::Create, &p, vec![version_of("First", &old)], &files);
        foreign.versions[0].project.id = Uuid::new_v4().to_string();
        assert!(s.import_complete(foreign).unwrap_err().contains("saved version"));
        nothing(&t);

        let mut unordered = bundle(ImportMode::Create, &p, vec![], &files);
        unordered.change.header.order.pop();
        assert!(s.import_complete(unordered).unwrap_err().contains("Section order"));
        nothing(&t);

        // The same file, allowed to lack the PDF its source lacked, is taken.
        let mut lacks = bundle(ImportMode::Create, &p, vec![version_of("First", &old)], &without_pdf);
        lacks.allowed_missing = vec![pdf.clone()];
        s.import_complete(lacks).unwrap();
        assert_eq!(s.load(&p.id).unwrap(), p);

        let before = dump(&s, &p.id);
        let again = s.import_complete(bundle(ImportMode::Create, &p, vec![], &files)).unwrap_err();
        assert!(again.contains("already exists"), "{again}");
        assert_eq!(dump(&s, &p.id), before);

        let gone = project();
        assert!(s.import_complete(bundle(ImportMode::Replace { expect_revision: 1 }, &gone, vec![], &[])).is_err());
        assert!(!t.path().join(&gone.id).exists(), "replacing must not make a project");
    }
    #[test]
    fn import_complete_replaces_keeping_the_earlier_writing_and_versions() {
        let t = tempfile::tempdir().unwrap();
        let mut s = Store::new(t.path().into()).unwrap();
        let (p, old, files) = carried();
        s.import_complete(bundle(ImportMode::Create, &p, vec![version_of("First", &old)], &files)).unwrap();
        let mine = s.snapshot(&p.id, "Mine").unwrap();
        let mut next = p.clone();
        next.revision = 2;
        next.title = "Carried back".into();
        let removed = next.entries.pop().unwrap();
        next.order.retain(|id| id != &removed.id);
        let added = section("Written on the other machine.");
        next.order.push(added.id.clone());
        next.entries.push(added);
        let new_picture = crate::assets::tests::png(4, 4);
        next.entries[0].content = serde_json::json!({"type":"doc","content":[
            {"type":"image","attrs":{"assetId":crate::assets::tests::id_of(&new_picture),"alt":"","title":null,"width":null,"height":null}}]});
        let arriving = version_of("From there", &old);

        // The project must still be the one that was looked at.
        for (expect, revision) in [(2, 3), (1, 3)] {
            let mut wrong = next.clone();
            wrong.revision = revision;
            let before = dump(&s, &p.id);
            let refused = s.import_complete(bundle(ImportMode::Replace { expect_revision: expect }, &wrong, vec![arriving.clone()], &[new_picture.clone()])).unwrap_err();
            assert!(refused.contains("changed while"), "{refused}");
            assert_eq!(dump(&s, &p.id), before);
        }

        // Neither the file nor the project has the new picture.
        let before = dump(&s, &p.id);
        let refused = s.import_complete(bundle(ImportMode::Replace { expect_revision: 1 }, &next, vec![arriving.clone()], &[])).unwrap_err();
        assert!(refused.contains("missing 1 file"), "{refused}");
        assert_eq!(dump(&s, &p.id), before);

        // The new picture comes with the file; the version's PDF and page are already here.
        s.import_complete(bundle(ImportMode::Replace { expect_revision: 1 }, &next, vec![arriving.clone()], &[new_picture.clone()])).unwrap();
        drop(s);
        let mut s = Store::new(t.path().into()).unwrap();
        assert_eq!(s.load(&p.id).unwrap(), next);
        assert_eq!(s.versions(&p.id, false).unwrap().iter().map(|v| v.name.clone()).collect::<Vec<_>>(), ["From there", "Mine", "First"]);
        assert_eq!(s.version(&p.id, &mine, false).unwrap(), p);
        assert_eq!(s.version(&p.id, "1", true).unwrap(), p, "what was here stays in History");
        assert_eq!(s.read_asset(&p.id, &crate::assets::tests::id_of(&new_picture)).unwrap(), new_picture);

        // A PDF this project lacks too may stay missing when the file says its source lacked it.
        let mut third = next.clone();
        third.revision = 3;
        with_research(&mut third, &"a".repeat(64), &crate::assets::tests::id_of(&files[2]));
        assert!(s.import_complete(bundle(ImportMode::Replace { expect_revision: 2 }, &third, vec![], &[])).unwrap_err().contains("missing 1 file"));
        let mut allowed = bundle(ImportMode::Replace { expect_revision: 2 }, &third, vec![], &[]);
        allowed.allowed_missing = vec!["a".repeat(64)];
        s.import_complete(allowed).unwrap();
        assert_eq!(s.load(&p.id).unwrap(), third);
    }
    #[test]
    fn import_complete_leaves_nothing_when_the_very_last_write_fails() {
        let t = tempfile::tempdir().unwrap();
        let mut s = Store::new(t.path().into()).unwrap();
        let (p, old, files) = carried();
        let versions = vec![version_of("First", &old), version_of("Second draft", &old)];
        let full = |tx: &Transaction| -> Result<()> {
            // Everything but the last version is in the transaction by now.
            let row = |sql: &str| tx.query_row(sql, [], |r| r.get::<_, i64>(0)).unwrap();
            assert_eq!(row("SELECT count(*) FROM project"), 1);
            assert!(row("SELECT count(*) FROM snapshots") >= 1);
            Err("database or disk is full".into())
        };
        let refused = s.import_complete_with(bundle(ImportMode::Create, &p, versions.clone(), &files), &full).unwrap_err();
        assert!(refused.contains("disk is full"), "{refused}");
        drop(s);
        let mut s = Store::new(t.path().into()).unwrap();
        assert!(!t.path().join(&p.id).exists(), "no folder, no row, no asset");
        assert_eq!(s.list().unwrap().projects.len(), 0);
        assert_eq!(s.list().unwrap().damaged.len(), 0);

        s.import_complete(bundle(ImportMode::Create, &p, vec![version_of("Kept", &old)], &files)).unwrap();
        s.snapshot(&p.id, "Mine").unwrap();
        let before = dump(&s, &p.id);
        let mut next = p.clone();
        next.revision = 2;
        next.title = "Carried back".into();
        let replaced = s.import_complete_with(
            bundle(ImportMode::Replace { expect_revision: 1 }, &next, versions, &[crate::assets::tests::png(5, 5)]), &full);
        assert!(replaced.unwrap_err().contains("disk is full"));
        drop(s);
        let mut s = Store::new(t.path().into()).unwrap();
        assert_eq!(dump(&s, &p.id), before, "the old project, its History, versions and files as they were");
        assert_eq!(s.load(&p.id).unwrap(), p);
    }
    #[test]
    fn import_complete_reads_the_body_the_app_sends() {
        // Made by importBody() in src/storeHomes/macHome.ts; src/carry/bringBack.test.ts keeps the two the same.
        let body: &[u8] = include_bytes!("../../tests/fixtures/import-body.bin");
        let sent = decode_import(body).unwrap();
        assert_eq!(sent.mode, ImportMode::Create);
        assert_eq!(sent.versions.len(), 1);
        assert_eq!(sent.assets.len(), 2);
        assert_eq!(sent.allowed_missing.len(), 1);
        let t = tempfile::tempdir().unwrap();
        let mut s = Store::new(t.path().into()).unwrap();
        let id = sent.change.header.id.clone();
        let (title, version, files) = (sent.change.header.title.clone(), sent.versions[0].clone(), sent.assets.clone());
        s.import_complete(sent).unwrap();
        assert_eq!(s.load(&id).unwrap().title, title);
        assert_eq!(s.version(&id, &version.key, false).unwrap(), version.project);
        for file in files {
            assert_eq!(s.read_asset(&id, &file.id).unwrap(), file.bytes);
        }
        // Cut short, one byte over, and a changed byte in the last file.
        assert!(decode_import(&body[..body.len() - 1]).unwrap_err().contains("incomplete"));
        assert!(decode_import(&[body, &[0]].concat()).unwrap_err().contains("incomplete"));
        let mut changed = body.to_vec();
        *changed.last_mut().unwrap() ^= 1;
        assert!(decode_import(&changed).unwrap_err().contains("do not match"));
        assert!(decode_import(&[1, 2]).unwrap_err().contains("incomplete"));
    }
    #[test]
    fn import_complete_reads_a_replace_mode() {
        let p = project();
        let head = serde_json::json!({"mode":{"kind":"replace","expectRevision":4},"change":{"header":p.header(),"entries":p.entries,"baseRevision":null},"versions":[],"assets":[],"allowedMissing":[]}).to_string();
        let body = [&(head.len() as u32).to_le_bytes()[..], head.as_bytes()].concat();
        assert_eq!(decode_import(&body).unwrap().mode, ImportMode::Replace { expect_revision: 4 });
    }
}
