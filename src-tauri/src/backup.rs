//! Readable, dated copies of a project in a folder chosen by its owner.
use chrono::{DateTime, Duration, SecondsFormat, Utc};
use serde::{Deserialize, Serialize};
use std::{
    ffi::OsStr,
    fs::{self, File, OpenOptions},
    io::{Read, Write},
    path::{Component, Path, PathBuf},
    sync::{Condvar, Mutex, MutexGuard},
};
use crate::store::err;
use tauri::Manager;
use uuid::Uuid;

type Result<T> = std::result::Result<T, String>;
const MARKER: &str = ".personal-word-backup.json";
const DEFAULT_FOLDER: &str = "Writing Software Backups";
/// How long quitting waits for a running backup. The page's own part of a quit is at most 3 seconds
/// (QUIT_BACKUP_LIMIT_MS in src/native/backup.ts), so both fit under quit.rs's watchdog with a second
/// left for the writing's own disk.
pub const QUIT_WAIT: std::time::Duration = std::time::Duration::from_secs(4);

/// The backups being written now, so that quitting can wait for them.
struct Running {
    count: usize,
    /// Quitting has stopped waiting: a backup that wakes up late removes no older copy.
    given_up: bool,
}
static RUNNING: Mutex<Running> = Mutex::new(Running { count: 0, given_up: false });
static ONE_ENDED: Condvar = Condvar::new();

fn running() -> MutexGuard<'static, Running> {
    RUNNING.lock().unwrap_or_else(|e| e.into_inner())
}

/// Held for as long as one backup is being written.
struct Writing;

impl Writing {
    fn begin() -> Self {
        let mut running = running();
        running.count += 1;
        // The app is open after all, as when a quit stopped because saving failed.
        running.given_up = false;
        Writing
    }
}

impl Drop for Writing {
    fn drop(&mut self) {
        running().count -= 1;
        ONE_ENDED.notify_all();
    }
}

/// Runs `work` where it may wait on the backup disk: never on the main thread, nor on one of the few
/// threads that every other command and quit itself need.
pub(crate) async fn on_worker<T: Send + 'static>(
    work: impl FnOnce() -> Result<T> + Send + 'static,
) -> Result<T> {
    tauri::async_runtime::spawn_blocking(work).await.map_err(err)?
}

#[derive(Serialize, Deserialize, Debug, Clone, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct BackupItem {
    pub path: String,
    pub made_at: String,
    /// The revision inside the newest copy; None for the older ones, and when it cannot be read.
    pub revision: Option<i64>,
    /// The edit time inside the newest copy, likewise.
    pub updated_at: Option<String>,
}

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Marker {
    project_id: String,
    made_at: String,
}

/// Said when the project went to Recently deleted under a running copy. The timer (movedAway in backup.ts) knows it.
const MOVED_AWAY: &str = "This project was moved while its backup was being made, so no backup was made.";

/// Runs on a blocking worker, so the window never waits for the copy.
#[tauri::command]
pub async fn backup_now(
    app: tauri::AppHandle,
    id: String,
    folder: String,
    keep: usize,
) -> Result<String> {
    on_worker(move || {
        let state = app.state::<crate::State>();
        let made = backup_from(&state, &id, Path::new(&folder), keep, Utc::now())?;
        crate::shell::allow_backup_folder(PathBuf::from(&folder).canonicalize().map_err(err)?);
        Ok(made.display().to_string())
    })
    .await
}

fn backup_from(
    state: &crate::State,
    id: &str,
    folder: &Path,
    keep: usize,
    now: DateTime<Utc>,
) -> Result<PathBuf> {
    let parsed = Uuid::parse_str(id).map_err(|_| "Invalid project identity.".to_string())?;
    let id = parsed.to_string();
    let _writing = Writing::begin();
    let root = state.0.lock().map_err(|e| e.to_string())?.root.clone();
    copy_now(state, &root, &id, folder, keep, now).map_err(|error| {
        let deleted = !root.join(&id).is_dir() && root.join(format!("{id}.deleted")).is_dir();
        if deleted { MOVED_AWAY.into() } else { error }
    })
}

fn copy_now(
    state: &crate::State,
    root: &Path,
    id: &str,
    folder: &Path,
    keep: usize,
    now: DateTime<Utc>,
) -> Result<PathBuf> {
    // A backup cannot start until SQLite's latest saved state has reached the readable mirrors.
    // No other pass may replace them until all three are read. The lock goes before the backup
    // folder is touched, so a slow disk there never holds up a pass, a save or quit's own copies.
    let mirrors = state.1.lock().unwrap_or_else(|e| e.into_inner());
    crate::store::sync_mirrors_locked(&state.0, &mirrors, Some(id), false, false)
        .into_iter()
        .map(|(_, result)| result)
        .collect::<Result<()>>()?;
    let readable = read_mirrors(root, id)?;
    drop(mirrors);
    write_backup(root, id, readable, folder, keep, now, &|| !running().given_up)
}

/// Returns once no backup is being written, or after `limit`: a disk that does not answer must not
/// keep the app from quitting. What such a backup leaves has no marker, so it is never listed.
pub fn wait_for_backups(limit: std::time::Duration) {
    let (mut running, _) = ONE_ENDED
        .wait_timeout_while(running(), limit, |running| running.count > 0)
        .unwrap_or_else(|e| e.into_inner());
    running.given_up = running.count > 0;
}

/// While a rehearsal names its folder, refuses a `path` whose real place is outside it. It is asked
/// before a folder is made, so it judges the nearest part that exists. It only ever refuses.
pub fn inside_rehearsal(root: Option<&OsStr>, path: &Path) -> Result<()> {
    let Some(root) = root else { return Ok(()) };
    let inside = !path.components().any(|part| part == Component::ParentDir)
        && Path::new(root).canonicalize().is_ok_and(|root| {
            path.ancestors()
                .find(|part| fs::symlink_metadata(part).is_ok())
                .and_then(|part| part.canonicalize().ok())
                .is_some_and(|real| real.starts_with(&root))
        });
    if inside {
        Ok(())
    } else {
        Err(format!(
            "{} is not inside the rehearsal folder, so nothing was made there.",
            path.display()
        ))
    }
}

/// The folder backups go to until the writer chooses one, made if it is not there yet.
#[tauri::command]
pub async fn default_backup_folder(app: tauri::AppHandle) -> Result<String> {
    on_worker(move || default_folder(&app)).await
}

fn default_folder(app: &tauri::AppHandle) -> Result<String> {
    let root = app.state::<crate::State>().0.lock().map_err(err)?.root.clone();
    // Automated runs get a folder of their own and never touch the real Documents.
    let smoke = cfg!(feature = "native-smoke")
        .then(|| std::env::var_os("FOLIO_SMOKE_DIR"))
        .flatten();
    let rehearsal = std::env::var_os("WRITING_SOFTWARE_REHEARSAL_ROOT");
    let folder = default_folder_for(
        &root,
        app.path().document_dir().ok(),
        smoke.as_deref(),
        rehearsal.as_deref(),
    )?;
    Ok(folder.display().to_string())
}

fn default_folder_for(
    root: &Path,
    documents: Option<PathBuf>,
    smoke: Option<&OsStr>,
    rehearsal: Option<&OsStr>,
) -> Result<PathBuf> {
    match smoke {
        Some(dir) => made_folder(root, &Path::new(dir).join("backups"), rehearsal),
        None => {
            let documents = documents
                .ok_or("No Documents folder was found, so no backup folder was made.")?;
            default_folder_in(root, &documents, rehearsal)
        }
    }
}

fn default_folder_in(root: &Path, documents: &Path, rehearsal: Option<&OsStr>) -> Result<PathBuf> {
    made_folder(root, &documents.join(DEFAULT_FOLDER), rehearsal)
}

fn made_folder(root: &Path, folder: &Path, rehearsal: Option<&OsStr>) -> Result<PathBuf> {
    inside_rehearsal(rehearsal, folder)?;
    fs::create_dir_all(folder)
        .map_err(|error| format!("The backup folder could not be made: {error}"))?;
    checked_folder(root, folder)
}

#[tauri::command]
pub async fn list_backups(
    id: String,
    folder: String,
    app: tauri::AppHandle,
) -> Result<Vec<BackupItem>> {
    on_worker(move || {
        let root = app.state::<crate::State>().0.lock().map_err(err)?.root.clone();
        let folder_path = checked_folder(&root, Path::new(&folder))?;
        crate::shell::allow_backup_folder(folder_path.clone());
        if id.is_empty() {
            return Ok(Vec::new());
        }
        list_backups_at(&root, &id, &folder_path)
    })
    .await
}

#[derive(Serialize, Debug, Clone, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct BackupFile {
    pub name: String,
    pub byte_length: u64,
}

/// What a finished backup folder holds that Restore needs: the project's JSON text and the
/// attachment files with their sizes. Reading never writes, creates or deletes anything.
#[derive(Serialize, Debug, Clone, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct BackupContents {
    pub project_json: String,
    pub files: Vec<BackupFile>,
}

#[tauri::command]
pub async fn read_backup(folder: String) -> Result<BackupContents> {
    on_worker(move || read_backup_at(Path::new(&folder))).await
}

/// Raw bytes of one attachment of a backup, built the way `read_asset` does.
#[tauri::command]
pub async fn read_backup_file(folder: String, name: String) -> Result<tauri::ipc::Response> {
    on_worker(move || read_backup_file_at(Path::new(&folder), &name))
        .await
        .map(tauri::ipc::Response::new)
}

const NOT_A_BACKUP: &str = "This folder is not a finished backup: choose one of the dated folders inside a project's backup folder.";
const NOT_REGULAR: &str = "A backup file is not a regular file.";

/// The folder must be a real directory (not a link) holding a marker with a valid project id.
fn finished_backup_id(folder: &Path) -> Result<String> {
    match fs::symlink_metadata(folder) {
        Ok(meta) if meta.file_type().is_dir() => {}
        _ => return Err(NOT_A_BACKUP.into()),
    }
    let marker = folder.join(MARKER);
    match fs::symlink_metadata(&marker) {
        Ok(meta) if meta.file_type().is_file() => {}
        _ => return Err(NOT_A_BACKUP.into()),
    }
    let bytes = read_regular_file(&marker)?;
    let marker: Marker = serde_json::from_slice(&bytes).map_err(|_| NOT_A_BACKUP.to_string())?;
    let id = Uuid::parse_str(&marker.project_id).map_err(|_| NOT_A_BACKUP.to_string())?;
    Ok(id.to_string())
}

/// `<64 lowercase hex>.<png|jpg|pdf|html>`: the names the store gives attachments.
fn is_attachment_name(name: &str) -> bool {
    match name.split_once('.') {
        Some((stem, extension)) => {
            crate::assets::is_asset_id(stem) && ["png", "jpg", "pdf", "html"].contains(&extension)
        }
        None => false,
    }
}

fn read_backup_at(folder: &Path) -> Result<BackupContents> {
    let marker_id = finished_backup_id(folder)?;
    let project_path = folder.join("project.json");
    match fs::symlink_metadata(&project_path) {
        Ok(meta) if meta.file_type().is_file() => {}
        Ok(_) => return Err(NOT_REGULAR.into()),
        Err(_) => return Err("This backup has no project.json.".into()),
    }
    let project_json = String::from_utf8(read_regular_file(&project_path)?)
        .map_err(|_| "This backup's project.json cannot be read.".to_string())?;
    let parsed: serde_json::Value = serde_json::from_str(&project_json)
        .map_err(|_| "This backup's project.json cannot be read.".to_string())?;
    let project_id = parsed
        .get("id")
        .and_then(|id| id.as_str())
        .and_then(|id| Uuid::parse_str(id).ok())
        .map(|id| id.to_string());
    if project_id.as_deref() != Some(marker_id.as_str()) {
        return Err("This backup's marker does not match its project.".into());
    }

    let attachments = folder.join("attachments");
    let mut files = Vec::new();
    match fs::symlink_metadata(&attachments) {
        Ok(meta) if meta.file_type().is_dir() => {
            for entry in fs::read_dir(&attachments).map_err(err)? {
                let entry = entry.map_err(err)?;
                let meta = fs::symlink_metadata(entry.path()).map_err(err)?;
                if !meta.file_type().is_file() {
                    return Err(NOT_REGULAR.into());
                }
                let name = entry.file_name().to_string_lossy().into_owned();
                if is_attachment_name(&name) {
                    files.push(BackupFile {
                        name,
                        byte_length: meta.len(),
                    });
                }
            }
        }
        Ok(_) => return Err(NOT_REGULAR.into()),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => {}
        Err(error) => return Err(err(error)),
    }
    files.sort_by(|a, b| a.name.cmp(&b.name));
    Ok(BackupContents { project_json, files })
}

fn read_backup_file_at(folder: &Path, name: &str) -> Result<Vec<u8>> {
    if !is_attachment_name(name) {
        return Err("That is not the name of a backup attachment.".into());
    }
    finished_backup_id(folder)?;
    let path = folder.join("attachments").join(name);
    let meta = fs::symlink_metadata(&path).map_err(err)?;
    if !meta.file_type().is_file() {
        return Err(NOT_REGULAR.into());
    }
    if meta.len() > crate::assets::MAX_ASSET_BYTES as u64 {
        return Err("A backup file is too large.".into());
    }
    read_regular_file(&path)
}

/// A project's readable files, all of one mirror pass, and the folder its attachments are in.
struct Readable {
    source: PathBuf,
    files: Vec<(&'static str, Vec<u8>)>,
}

fn read_mirrors(root: &Path, id: &str) -> Result<Readable> {
    let storage = root.canonicalize().map_err(err)?;
    let source = storage.join(id);
    let source_meta = fs::symlink_metadata(&source).map_err(err)?;
    if !source_meta.file_type().is_dir() {
        return Err("Project storage is not a real folder.".into());
    }
    let mut files = Vec::new();
    for name in ["project.json", "manuscript.txt", "fragments.txt"] {
        files.push((name, read_regular_file(&source.join(name))?));
    }
    Ok(Readable { source, files })
}

#[cfg(test)]
fn backup_at(
    root: &Path,
    id: &str,
    folder: &Path,
    keep: usize,
    now: DateTime<Utc>,
) -> Result<PathBuf> {
    write_backup(root, id, read_mirrors(root, id)?, folder, keep, now, &|| true)
}

fn write_backup(
    root: &Path,
    id: &str,
    readable: Readable,
    folder: &Path,
    keep: usize,
    now: DateTime<Utc>,
    // Asked before each older copy is removed.
    may_prune: &dyn Fn() -> bool,
) -> Result<PathBuf> {
    if ![5, 10, 30].contains(&keep) {
        return Err("Choose to keep 5, 10 or 30 backups.".into());
    }
    let folder = checked_folder(root, folder)?;
    let Readable { source, files } = readable;
    let title = read_title(&files[0].1)?;
    let project_folder = folder.join(format!("{} ({})", safe_title(&title), &id[..8]));
    match fs::symlink_metadata(&project_folder) {
        Ok(meta) if meta.file_type().is_dir() => {}
        Ok(_) => return Err("A backup path component is not a real folder.".into()),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => {
            fs::create_dir(&project_folder).map_err(err)?
        }
        Err(error) => return Err(err(error)),
    }

    // A second backup in the same minute must never replace the first one. Move forward to
    // the next unused minute while keeping every backup folder in the documented date format.
    // create_dir reserves the target atomically and refuses to replace an existing user folder.
    let mut time = now;
    let mut target = project_folder.join(date_folder(time));
    let mut created = false;
    for _ in 0..(24 * 60) {
        match fs::create_dir(&target) {
            Ok(()) => {
                created = true;
                break;
            }
            Err(error) if error.kind() == std::io::ErrorKind::AlreadyExists => {
                time += Duration::minutes(1);
                target = project_folder.join(date_folder(time));
            }
            Err(error) => return Err(err(error)),
        }
    }
    if !created {
        return Err("No unused backup minute is available today.".into());
    }

    // Folder labels use the owner's local clock; the marker keeps UTC for stable ordering
    // across DST changes and for folders created by older UTC-naming builds.
    let made_at = now.to_rfc3339_opts(SecondsFormat::Secs, true);
    let marker = Marker {
        project_id: id.to_string(),
        made_at: made_at.clone(),
    };
    let copy_result = (|| {
        for (name, bytes) in &files {
            write_new_file(&target.join(name), bytes)?;
        }
        copy_attachments(&source, &target)?;
        let bytes = serde_json::to_vec(&marker).map_err(err)?;
        write_new_file(&target.join(MARKER), &bytes)?;
        File::open(&target)
            .and_then(|dir| dir.sync_all())
            .map_err(err)?;
        Ok::<(), String>(())
    })();
    if let Err(error) = copy_result {
        // `target` was atomically created by this invocation and has not been reported as a backup.
        let _ = fs::remove_dir_all(&target);
        // Only when it holds no other backup.
        let _ = fs::remove_dir(&project_folder);
        return Err(error);
    }

    let mut own_paths = match owned_backups(&folder, id) {
        Ok(paths) => paths,
        Err(error) => {
            eprintln!("Backup pruning could not list old backups: {error}");
            return Ok(target);
        }
    };
    own_paths.sort_by(|a, b| a.0.cmp(&b.0));
    // This copy is known by its time and date folder, not its path: after a rename that only changes capitals, the
    // disk still spells the project's folder the old way.
    let prior_paths = own_paths
        .into_iter()
        .filter(|(made, path)| (made, path.file_name()) != (&made_at, target.file_name()))
        .collect::<Vec<_>>();
    let remove_count = prior_paths.len().saturating_add(1).saturating_sub(keep);
    for (_, path) in prior_paths.into_iter().take(remove_count) {
        if !may_prune() {
            break;
        }
        // The marker goes first: an old copy that is only half removed is never listed or restored.
        match fs::remove_file(path.join(MARKER)).and_then(|()| fs::remove_dir_all(&path)) {
            Ok(()) => {}
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => {}
            // The new backup is complete; an old copy that cannot be removed is only logged.
            Err(error) => eprintln!("Backup pruning could not remove an old backup: {error}"),
        }
    }
    Ok(target)
}

fn list_backups_at(root: &Path, id: &str, folder: &Path) -> Result<Vec<BackupItem>> {
    let parsed = Uuid::parse_str(id).map_err(|_| "Invalid project identity.".to_string())?;
    let id = parsed.to_string();
    let folder = checked_folder(root, folder)?;
    let mut out: Vec<BackupItem> = owned_backups(&folder, &id)?
        .into_iter()
        .map(|(made_at, path)| BackupItem {
            path: path.display().to_string(),
            made_at,
            revision: None,
            updated_at: None,
        })
        .collect();
    out.sort_by(|a, b| a.made_at.cmp(&b.made_at));
    if let Some(newest) = out.last_mut() {
        if let Some(copied) = copied_header(Path::new(&newest.path)) {
            newest.revision = Some(copied.revision);
            newest.updated_at = Some(copied.updated_at);
        }
    }
    Ok(out)
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct CopiedHeader {
    revision: i64,
    updated_at: String,
}

/// Which state of the project a finished copy holds, if its project.json can be read.
fn copied_header(copy: &Path) -> Option<CopiedHeader> {
    let bytes = read_regular_file(&copy.join("project.json")).ok()?;
    serde_json::from_slice(&bytes).ok()
}

/// Every finished copy of one project in the backup folder, under whatever title it had then.
fn owned_backups(folder: &Path, id: &str) -> Result<Vec<(String, PathBuf)>> {
    let suffix = format!(" ({})", &id[..8]);
    let mut out = Vec::new();
    for entry in fs::read_dir(folder).map_err(err)? {
        let entry = entry.map_err(err)?;
        let name = entry.file_name().to_string_lossy().into_owned();
        if !name.ends_with(&suffix) || !entry.file_type().map_err(err)?.is_dir() {
            continue;
        }
        let project_folder = entry.path();
        out.extend(owned_backup_paths(&project_folder, id)?);
    }
    Ok(out)
}

fn owned_backup_paths(project_folder: &Path, id: &str) -> Result<Vec<(String, PathBuf)>> {
    let mut out = Vec::new();
    let entries = match fs::read_dir(project_folder) {
        Ok(entries) => entries,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(out),
        Err(error) => return Err(err(error)),
    };
    for entry in entries {
        let entry = entry.map_err(err)?;
        let name = entry.file_name().to_string_lossy().into_owned();
        if !is_date_folder(&name) || !entry.file_type().map_err(err)?.is_dir() {
            continue;
        }
        let path = entry.path();
        let marker_path = path.join(MARKER);
        let bytes = match read_regular_file(&marker_path) {
            Ok(bytes) => bytes,
            Err(_) => continue,
        };
        let marker: Marker = match serde_json::from_slice::<Marker>(&bytes) {
            Ok(marker) if marker.project_id == id => marker,
            _ => continue,
        };
        out.push((marker.made_at, path));
    }
    Ok(out)
}

fn checked_folder(root: &Path, folder: &Path) -> Result<PathBuf> {
    let storage = root.canonicalize().map_err(err)?;
    let meta = fs::symlink_metadata(folder)
        .map_err(|_| "Choose an existing backup folder.".to_string())?;
    if !meta.file_type().is_dir() {
        return Err("The backup destination must be a real folder.".into());
    }
    let folder = folder.canonicalize().map_err(err)?;
    let is_root = folder.parent().is_none();
    // The home folder itself and every folder above it (such as /Users) are too broad to hold backups.
    let holds_home = std::env::var_os("HOME")
        .and_then(|home| PathBuf::from(home).canonicalize().ok())
        .is_some_and(|home| home.starts_with(&folder));
    if is_root || holds_home {
        return Err("Choose a folder of its own for backups.".into());
    }
    if folder == storage || folder.starts_with(&storage) {
        return Err("Choose a backup folder outside your writing folder.".into());
    }
    Ok(folder)
}

fn read_title(project_json: &[u8]) -> Result<String> {
    let value: serde_json::Value = serde_json::from_slice(project_json).map_err(err)?;
    value
        .get("title")
        .and_then(serde_json::Value::as_str)
        .map(str::to_owned)
        .ok_or_else(|| "The readable project copy has no title.".into())
}

fn safe_title(title: &str) -> String {
    let safe = title
        .chars()
        .map(|ch| {
            if ch == '/' || ch == '\\' || ch == ':' || ch.is_control() {
                ' '
            } else {
                ch
            }
        })
        .collect::<String>();
    // A folder whose name starts with a period is hidden by the Finder.
    let safe = safe.trim().trim_matches(['.', ' ']);
    let limited = safe.chars().take(80).collect::<String>();
    if limited.is_empty() {
        "Untitled".into()
    } else {
        limited
    }
}

fn date_folder(time: DateTime<Utc>) -> String {
    time.with_timezone(&chrono::Local)
        .format("%Y-%m-%d %H%M")
        .to_string()
}

fn is_date_folder(name: &str) -> bool {
    if name.len() != 15 {
        return false;
    }
    let digits = name.bytes().enumerate().all(|(i, c)| {
        if [4, 7].contains(&i) {
            c == b'-'
        } else if i == 10 {
            c == b' '
        } else {
            c.is_ascii_digit()
        }
    });
    digits && chrono::NaiveDateTime::parse_from_str(name, "%Y-%m-%d %H%M").is_ok()
}

fn copy_attachments(source: &Path, destination: &Path) -> Result<()> {
    let attachments = source.join("attachments");
    let meta = match fs::symlink_metadata(&attachments) {
        Ok(meta) => meta,
        // None to copy, unless the whole project went.
        Err(error) if error.kind() == std::io::ErrorKind::NotFound && source.is_dir() => return Ok(()),
        Err(error) => return Err(err(error)),
    };
    if meta.file_type().is_symlink() || !meta.file_type().is_dir() {
        return Err("Project images are not in a real folder.".into());
    }
    let destination_attachments = destination.join("attachments");
    fs::create_dir(&destination_attachments).map_err(err)?;
    for entry in fs::read_dir(&attachments).map_err(err)? {
        let entry = entry.map_err(err)?;
        let source_file = entry.path();
        // An attachment another pass is still writing; it can be gone a moment later.
        if source_file.extension() == Some(OsStr::new("tmp")) {
            continue;
        }
        let name = entry.file_name();
        let meta = fs::symlink_metadata(&source_file).map_err(err)?;
        if meta.file_type().is_symlink() || !meta.file_type().is_file() {
            return Err("A project attachment is not a regular file; no backup was made.".into());
        }
        copy_regular_file(&source_file, &destination_attachments.join(name))?;
    }
    Ok(())
}

/// Pictures and PDFs never change, so a backup shares their blocks with the project, and nothing is written again. Where the
/// disk cannot do that (the backups are on another one), and for a file locked in the Finder, whose copy would be locked too
/// and could never be pruned, the bytes are copied.
fn copy_regular_file(source: &Path, destination: &Path) -> Result<()> {
    if !locked(source) && crate::store::clone_file(source, destination).is_ok() {
        #[cfg(test)]
        tests::after_read(source);
        // A clone reads nothing, so it is read here: a picture on a bad spot of the disk is no backup, and must not be the
        // reason that an older, whole one is pruned.
        let mut copy = File::open(destination).map_err(err)?;
        std::io::copy(&mut copy, &mut std::io::sink()).map_err(err)?;
        return copy.sync_all().map_err(err);
    }
    write_new_file(destination, &read_regular_file(source)?)
}

#[cfg(target_os = "macos")]
fn locked(path: &Path) -> bool {
    use std::os::macos::fs::MetadataExt;
    fs::symlink_metadata(path).map_or(true, |meta| meta.st_flags() & (libc::UF_IMMUTABLE | libc::UF_APPEND) != 0)
}

#[cfg(not(target_os = "macos"))]
fn locked(_: &Path) -> bool {
    false
}

fn write_new_file(destination: &Path, bytes: &[u8]) -> Result<()> {
    let mut out = OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(destination)
        .map_err(err)?;
    out.write_all(bytes).map_err(err)?;
    out.sync_all().map_err(err)
}

fn read_regular_file(path: &Path) -> Result<Vec<u8>> {
    let meta = fs::symlink_metadata(path).map_err(err)?;
    if meta.file_type().is_symlink() || !meta.file_type().is_file() {
        return Err("A readable project file is not a regular file; no backup was made.".into());
    }
    let mut file = open_nofollow(path).map_err(err)?;
    let opened = file.metadata().map_err(err)?;
    if !opened.is_file() || opened.len() != meta.len() {
        return Err("A readable project file changed while it was being copied.".into());
    }
    let mut bytes = Vec::with_capacity(opened.len() as usize);
    file.read_to_end(&mut bytes).map_err(err)?;
    #[cfg(test)]
    tests::after_read(path);
    Ok(bytes)
}

#[cfg(unix)]
fn open_nofollow(path: &Path) -> std::io::Result<File> {
    use std::os::unix::fs::OpenOptionsExt;
    OpenOptions::new()
        .read(true)
        .custom_flags(libc::O_NOFOLLOW)
        .open(path)
}

#[cfg(not(unix))]
fn open_nofollow(path: &Path) -> std::io::Result<File> {
    OpenOptions::new().read(true).open(path)
}

#[cfg(test)]
mod tests {
    use super::*;
    use base64::Engine;
    use chrono::TimeZone;
    use tempfile::tempdir;

    thread_local! {
        /// What a test does right after this thread has read one file, in the middle of a copy.
        static AFTER_READ: std::cell::RefCell<Option<Box<dyn FnMut(&Path)>>> =
            const { std::cell::RefCell::new(None) };
    }

    pub(super) fn after_read(path: &Path) {
        // Taken out while it runs, so it may read files itself.
        let hook = AFTER_READ.with(|hook| hook.borrow_mut().take());
        if let Some(mut run) = hook {
            run(path);
            AFTER_READ.with(|hook| *hook.borrow_mut() = Some(run));
        }
    }

    fn project(root: &Path, id: &str, title: &str) -> PathBuf {
        let mut store = crate::Store::new(root.to_path_buf()).unwrap();
        let entry_id = Uuid::new_v4().to_string();
        let mut project = crate::Project {
            id: id.to_owned(),
            title: title.to_owned(),
            created_at: "2026-12-01T00:00:00Z".into(),
            updated_at: "2026-12-01T00:00:00Z".into(),
            revision: 1,
            order: vec![entry_id.clone()],
            entries: vec![crate::store::Entry {
                id: entry_id,
                kind: "section".into(),
                title: "Opening".into(),
                content: serde_json::json!({"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"A readable manuscript"}]}]}),
                text: "A readable manuscript".into(),
                updated_at: "2026-12-01T00:00:00Z".into(),
                origin: None,
                extra: Default::default(),
            }],
            extra: Default::default(),
        };
        store.save(&project).unwrap();

        let image_bytes = crate::assets::tests::png(2, 3);
        let image_id = crate::assets::tests::id_of(&image_bytes);
        let image = crate::assets::AssetUpload {
            id: image_id.clone(),
            meta: crate::assets::tests::meta_of(&image_bytes),
            data: base64::engine::general_purpose::STANDARD.encode(&image_bytes),
        };
        store.stage_assets(id, &[image]).unwrap();
        project.revision = 2;
        project.entries[0].content = serde_json::json!({"type":"doc","content":[
            {"type":"paragraph","content":[{"type":"text","text":"A readable manuscript"}]},
            {"type":"image","attrs":{"assetId":image_id,"alt":"Map","title":null,"width":null,"height":null}}
        ]});
        store.save(&project).unwrap();

        let pdf_bytes = crate::assets::tests::pdf("1 0 obj <<>> endobj");
        let pdf_id = crate::assets::tests::id_of(&pdf_bytes);
        let pdf = crate::assets::AssetUpload {
            id: pdf_id.clone(),
            meta: crate::assets::tests::meta_of(&pdf_bytes),
            data: base64::engine::general_purpose::STANDARD.encode(&pdf_bytes),
        };
        store.stage_assets(id, &[pdf]).unwrap();
        project.revision = 3;
        project.extra.insert(
            "research".into(),
            serde_json::json!({"sources":[{"id":"source","title":"Source","authors":[],"kind":"book","pdf":{"assetId":pdf_id,"name":"source.pdf","byteLength":pdf_bytes.len()}}],"notes":[],"footnotes":[]}),
        );
        store.save(&project).unwrap();
        let state = crate::State(Mutex::new(store), Mutex::new(()), Default::default());
        crate::sync_mirrors(&state, Some(id)).unwrap();
        root.join(id)
    }

    /// A project called `title` in a storage folder of its own, beside an empty folder for its copies.
    fn seeded(title: &str) -> (tempfile::TempDir, tempfile::TempDir, String) {
        let storage = tempdir().unwrap();
        let destination = tempdir().unwrap();
        let id = Uuid::new_v4().to_string();
        project(storage.path(), &id, title);
        (storage, destination, id)
    }

    fn at(day: u32) -> DateTime<Utc> {
        Utc.with_ymd_and_hms(2026, 12, day, 14, 5, 0).unwrap()
    }

    #[test]
    fn a_project_deleted_while_its_backup_is_made_leaves_no_backup_and_says_so() {
        let _alone = ONE_AT_A_TIME.lock().unwrap_or_else(|e| e.into_inner());
        // Deleted before the last text is read, and between the texts and the attachments.
        for (last_read, earlier) in [("project.json", true), ("fragments.txt", true), ("fragments.txt", false)] {
            let storage = tempdir().unwrap();
            let destination = tempdir().unwrap();
            let id = Uuid::new_v4().to_string();
            let source = project(storage.path(), &id, "Deleted meanwhile").canonicalize().unwrap();
            let store = crate::Store::new(storage.path().to_path_buf()).unwrap();
            let state = crate::State(Mutex::new(store), Mutex::new(()), Default::default());
            let good = earlier.then(|| backup_from(&state, &id, destination.path(), 5, at(1)).unwrap());
            let aside = source.with_file_name(format!("{id}.deleted"));
            AFTER_READ.with(|hook| {
                *hook.borrow_mut() = Some(Box::new(move |path: &Path| {
                    if path == source.join(last_read) {
                        fs::rename(&source, &aside).unwrap();
                    }
                }));
            });

            let refused = backup_from(&state, &id, destination.path(), 5, at(2));

            AFTER_READ.with(|hook| hook.borrow_mut().take());
            assert_eq!(refused.unwrap_err(), MOVED_AWAY, "after {last_read}");
            let listed = list_backups_at(storage.path(), &id, destination.path()).unwrap();
            assert_eq!(listed.iter().map(|b| b.path.clone()).collect::<Vec<_>>(), good.iter().map(|g| g.display().to_string()).collect::<Vec<_>>());
            // Nor an empty folder named after it, when it was its first.
            assert_eq!(fs::read_dir(destination.path()).unwrap().count(), earlier as usize);
            // The backup disk is not there either: that it was deleted still comes first.
            let gone = destination.path().join("not here");
            assert_eq!(backup_from(&state, &id, &gone, 5, at(3)).unwrap_err(), MOVED_AWAY);
        }
    }

    #[test]
    fn backup_copies_the_readable_project_and_images() {
        let (storage, destination, id) = seeded("My / project");

        let path = backup_at(storage.path(), &id, destination.path(), 10, at(1)).unwrap();

        assert_eq!(
            path.file_name().unwrap().to_string_lossy(),
            at(1)
                .with_timezone(&chrono::Local)
                .format("%Y-%m-%d %H%M")
                .to_string()
        );
        assert_eq!(
            fs::read(path.join("project.json")).unwrap(),
            fs::read(storage.path().join(&id).join("project.json")).unwrap()
        );
        assert_eq!(
            fs::read(path.join("manuscript.txt")).unwrap(),
            fs::read(storage.path().join(&id).join("manuscript.txt")).unwrap()
        );
        assert_eq!(
            fs::read(path.join("fragments.txt")).unwrap(),
            fs::read(storage.path().join(&id).join("fragments.txt")).unwrap()
        );
        let source = storage.path().join(&id);
        for extension in [".png", ".pdf"] {
            let name = attachment_named(&source, extension);
            assert_eq!(
                fs::read(path.join("attachments").join(&name)).unwrap(),
                fs::read(source.join("attachments").join(&name)).unwrap()
            );
        }
        assert!(path.join(MARKER).is_file());
    }

    fn backup_with_files() -> (tempfile::TempDir, tempfile::TempDir, String, PathBuf) {
        let (storage, destination, id) = seeded("Readable");
        let made = backup_at(storage.path(), &id, destination.path(), 10, at(1)).unwrap();
        (storage, destination, id, made)
    }

    fn attachment_named(folder: &Path, extension: &str) -> String {
        fs::read_dir(folder.join("attachments"))
            .unwrap()
            .map(|entry| entry.unwrap().file_name().to_string_lossy().into_owned())
            .find(|name| name.ends_with(extension))
            .unwrap()
    }

    #[test]
    fn read_backup_returns_the_project_json_and_lists_the_attachments() {
        let (_storage, _destination, _id, made) = backup_with_files();

        let contents = read_backup_at(&made).unwrap();

        assert_eq!(
            contents.project_json,
            fs::read_to_string(made.join("project.json")).unwrap()
        );
        assert_eq!(contents.files.len(), 2);
        for extension in [".png", ".pdf"] {
            let name = attachment_named(&made, extension);
            let length = fs::metadata(made.join("attachments").join(&name)).unwrap().len();
            assert!(contents
                .files
                .contains(&BackupFile { name, byte_length: length }));
        }
    }

    #[test]
    fn read_backup_file_returns_exactly_the_pdfs_bytes() {
        let (_storage, _destination, _id, made) = backup_with_files();
        let pdf = attachment_named(&made, ".pdf");

        let bytes = read_backup_file_at(&made, &pdf).unwrap();

        assert_eq!(bytes, fs::read(made.join("attachments").join(&pdf)).unwrap());
    }

    #[test]
    fn read_backup_refuses_a_folder_without_the_finished_marker() {
        let (_storage, _destination, _id, made) = backup_with_files();
        let words = "This folder is not a finished backup: choose one of the dated folders inside a project's backup folder.";
        fs::remove_file(made.join(MARKER)).unwrap();
        assert_eq!(read_backup_at(&made).unwrap_err(), words);
        let pdf = attachment_named(&made, ".pdf");
        assert_eq!(read_backup_file_at(&made, &pdf).unwrap_err(), words);
        // A folder that does not exist, and a plain file, are refused the same way.
        assert_eq!(read_backup_at(&made.join("nowhere")).unwrap_err(), words);
        assert_eq!(read_backup_at(&made.join("project.json")).unwrap_err(), words);
    }

    #[test]
    fn read_backup_refuses_a_marker_that_belongs_to_another_project() {
        let (_storage, _destination, _id, made) = backup_with_files();
        let other = Uuid::new_v4().to_string();
        fs::write(
            made.join(MARKER),
            format!(r#"{{"projectId":"{other}","madeAt":"2026-12-01T14:05:00Z"}}"#),
        )
        .unwrap();

        assert_eq!(
            read_backup_at(&made).unwrap_err(),
            "This backup's marker does not match its project."
        );
    }

    #[cfg(unix)]
    #[test]
    fn read_backup_refuses_a_symlink_in_attachments() {
        let (_storage, _destination, _id, made) = backup_with_files();
        let outside = tempdir().unwrap();
        fs::write(outside.path().join("secret.png"), b"secret").unwrap();
        let png = made.join("attachments").join(attachment_named(&made, ".png"));
        fs::remove_file(&png).unwrap();
        std::os::unix::fs::symlink(outside.path().join("secret.png"), &png).unwrap();

        assert_eq!(
            read_backup_at(&made).unwrap_err(),
            "A backup file is not a regular file."
        );
        let name = png.file_name().unwrap().to_string_lossy().into_owned();
        assert_eq!(
            read_backup_file_at(&made, &name).unwrap_err(),
            "A backup file is not a regular file."
        );
    }

    #[test]
    fn read_backup_refuses_an_attachment_folder_entry_that_is_not_a_file() {
        let (_storage, _destination, _id, made) = backup_with_files();
        fs::create_dir(made.join("attachments").join("a-folder")).unwrap();

        assert_eq!(
            read_backup_at(&made).unwrap_err(),
            "A backup file is not a regular file."
        );
    }

    #[test]
    fn read_backup_file_refuses_odd_names_and_oversize_files() {
        let (_storage, _destination, _id, made) = backup_with_files();
        let good = "a".repeat(64);
        for bad in [
            "".to_string(),
            "../project.json".to_string(),
            "a.pdf".to_string(),
            format!("../{good}.pdf"),
            format!("{good}.exe"),
            format!("{}.pdf", "a".repeat(63)),
            format!("{good}.PDF"),
        ] {
            assert_eq!(
                read_backup_file_at(&made, &bad).unwrap_err(),
                "That is not the name of a backup attachment.",
                "name {bad:?}"
            );
        }
        let big = made.join("attachments").join(format!("{good}.pdf"));
        let file = File::create(&big).unwrap();
        file.set_len(crate::assets::MAX_ASSET_BYTES as u64 + 1).unwrap();
        assert_eq!(
            read_backup_file_at(&made, &format!("{good}.pdf")).unwrap_err(),
            "A backup file is too large."
        );
        file.set_len(16).unwrap();
        assert_eq!(read_backup_file_at(&made, &format!("{good}.pdf")).unwrap().len(), 16);
        // A well-formed name that is not in the folder is an error, not a created file.
        let absent = format!("{}.png", "b".repeat(64));
        assert!(read_backup_file_at(&made, &absent).is_err());
        assert!(!made.join("attachments").join(&absent).exists());
    }

    #[test]
    fn reading_a_backup_changes_nothing_on_disk() {
        let (_storage, _destination, _id, made) = backup_with_files();
        let before = tree(&made);
        read_backup_at(&made).unwrap();
        read_backup_file_at(&made, &attachment_named(&made, ".pdf")).unwrap();
        assert_eq!(before, tree(&made));
    }

    /// Three PDFs of about 20 MB each (sparse on creation) in a project's attachments.
    fn project_with_large_pdfs(root: &Path, id: &str) -> Vec<(String, u64)> {
        let dir = project(root, id, "Big PDFs");
        let length = 20 * 1024 * 1024;
        let mut made = Vec::new();
        for digit in ["1", "2", "3"] {
            let name = format!("{}.pdf", digit.repeat(64));
            File::create(dir.join("attachments").join(&name))
                .unwrap()
                .set_len(length)
                .unwrap();
            made.push((name, length));
        }
        made
    }

    fn dated_folders(destination: &Path, id: &str) -> Vec<String> {
        let project_folder = destination.join(format!("Big PDFs ({})", &id[..8]));
        let mut names: Vec<String> = fs::read_dir(project_folder)
            .unwrap()
            .map(|entry| entry.unwrap().file_name().to_string_lossy().into_owned())
            .filter(|name| is_date_folder(name))
            .collect();
        names.sort();
        names
    }

    /// Every backup used to write all pictures and PDFs again: the disk had to hold them ten times over.
    #[cfg(target_os = "macos")]
    #[test]
    fn backups_share_the_blocks_of_pictures_and_pdfs() {
        use std::os::fd::AsRawFd;
        let (storage, destination) = (tempdir().unwrap(), tempdir().unwrap());
        let id = Uuid::new_v4().to_string();
        let dir = project(storage.path(), &id, "Shared");
        let name = format!("{}.pdf", "4".repeat(64));
        let original = dir.join("attachments").join(&name);
        fs::write(&original, vec![7u8; 1 << 20]).unwrap();
        let block = |path: &Path| {
            let file = File::open(path).unwrap();
            let mut place = libc::log2phys { l2p_flags: 0, l2p_contigbytes: 4096, l2p_devoffset: 1 << 19 };
            assert_eq!(unsafe { libc::fcntl(file.as_raw_fd(), libc::F_LOG2PHYS_EXT, &mut place) }, 0);
            place.l2p_devoffset
        };
        let copies = [1, 2].map(|day| backup_at(storage.path(), &id, destination.path(), 10, at(day)).unwrap().join("attachments").join(&name));
        for copy in &copies {
            assert_eq!(block(copy), block(&original), "the PDF was written again");
        }
        // The copies are files of their own: what happens to the project's file does not reach them.
        fs::write(&original, b"changed").unwrap();
        fs::remove_file(&original).unwrap();
        for copy in &copies {
            assert!(fs::read(copy).unwrap() == vec![7u8; 1 << 20]);
        }
    }

    /// Of a link, the link itself would be cloned: a backup must hold the picture, never a pointer to somewhere else.
    #[cfg(target_os = "macos")]
    #[test]
    fn a_link_is_never_cloned() {
        let t = tempdir().unwrap();
        let (secret, link, copy) = (t.path().join("secret"), t.path().join("link"), t.path().join("copy"));
        fs::write(&secret, "outside").unwrap();
        std::os::unix::fs::symlink(&secret, &link).unwrap();
        assert!(crate::store::clone_file(&link, &copy).is_err());
        assert!(fs::symlink_metadata(&copy).is_err(), "something was left behind");
    }

    /// A file locked in the Finder: a locked copy could never be pruned.
    #[cfg(target_os = "macos")]
    #[test]
    fn a_locked_picture_is_copied_unlocked() {
        use std::os::{macos::fs::MetadataExt, unix::ffi::OsStrExt};
        let (storage, destination) = (tempdir().unwrap(), tempdir().unwrap());
        let id = Uuid::new_v4().to_string();
        let dir = project(storage.path(), &id, "Locked");
        let original = dir.join("attachments").join(format!("{}.pdf", "5".repeat(64)));
        fs::write(&original, b"%PDF-1.7 locked").unwrap();
        let path = std::ffi::CString::new(original.as_os_str().as_bytes()).unwrap();
        assert_eq!(unsafe { libc::chflags(path.as_ptr(), libc::UF_IMMUTABLE) }, 0);
        let made = backup_at(storage.path(), &id, destination.path(), 10, at(1));
        assert_eq!(unsafe { libc::chflags(path.as_ptr(), 0) }, 0);
        let copy = made.unwrap().join("attachments").join(original.file_name().unwrap());
        assert_eq!(fs::read(&copy).unwrap(), b"%PDF-1.7 locked");
        assert_eq!(fs::metadata(&copy).unwrap().st_flags() & libc::UF_IMMUTABLE, 0);
    }

    /// A clone is made without reading a byte, so a PDF on a bad spot of the disk would pass for a good copy, and the older
    /// backups, which still hold it whole, would be pruned. A folder in its place stands in for the bad spot: it opens and
    /// syncs, but cannot be read.
    #[cfg(target_os = "macos")]
    #[test]
    fn a_shared_copy_that_cannot_be_read_is_no_backup() {
        let (storage, destination) = (tempdir().unwrap(), tempdir().unwrap());
        let id = Uuid::new_v4().to_string();
        let dir = project(storage.path(), &id, "Unreadable");
        let name = format!("{}.pdf", "6".repeat(64));
        fs::write(dir.join("attachments").join(&name), b"%PDF-1.7 whole").unwrap();
        let good = backup_at(storage.path(), &id, destination.path(), 5, at(1)).unwrap();
        let (kept, pdf) = (good.clone(), name.clone());
        AFTER_READ.with(|hook| {
            *hook.borrow_mut() = Some(Box::new(move |path| {
                if path.file_name() != Some(OsStr::new(&pdf)) {
                    return;
                }
                for backup in fs::read_dir(kept.parent().unwrap()).unwrap().map(|entry| entry.unwrap().path()) {
                    let copy = backup.join("attachments").join(&pdf);
                    if backup != kept && copy.is_file() {
                        fs::remove_file(&copy).unwrap();
                        fs::create_dir(&copy).unwrap();
                    }
                }
            }))
        });
        let made = backup_at(storage.path(), &id, destination.path(), 5, at(2));
        AFTER_READ.with(|hook| *hook.borrow_mut() = None);
        assert!(made.is_err(), "a PDF nobody can read passed for a backup");
        assert_eq!(fs::read(good.join("attachments").join(&name)).unwrap(), b"%PDF-1.7 whole");
    }

    #[test]
    fn a_backup_holds_three_large_pdfs_with_equal_lengths() {
        let storage = tempdir().unwrap();
        let destination = tempdir().unwrap();
        let id = Uuid::new_v4().to_string();
        let pdfs = project_with_large_pdfs(storage.path(), &id);

        let made = backup_at(storage.path(), &id, destination.path(), 10, at(1)).unwrap();

        for (name, length) in pdfs {
            let copied = fs::metadata(made.join("attachments").join(&name)).unwrap();
            assert_eq!(copied.len(), length, "{name}");
            let original = fs::metadata(storage.path().join(&id).join("attachments").join(&name)).unwrap();
            assert_eq!(copied.len(), original.len(), "{name}");
        }
        assert!(made.join(MARKER).is_file());
    }

    #[test]
    fn seven_backups_with_keep_five_leave_the_five_newest() {
        let storage = tempdir().unwrap();
        let destination = tempdir().unwrap();
        let id = Uuid::new_v4().to_string();
        project_with_large_pdfs(storage.path(), &id);
        let mut all = Vec::new();
        for day in 1..=7 {
            let made = backup_at(storage.path(), &id, destination.path(), 5, at(day)).unwrap();
            all.push(made.file_name().unwrap().to_string_lossy().into_owned());
        }

        let left = dated_folders(destination.path(), &id);

        let mut newest = all[2..].to_vec();
        newest.sort();
        assert_eq!(left.len(), 5);
        assert_eq!(left, newest);
    }

    #[cfg(unix)]
    #[test]
    fn a_pdf_that_cannot_be_read_fails_the_backup_and_leaves_earlier_backups_alone() {
        use std::os::unix::fs::PermissionsExt;
        let storage = tempdir().unwrap();
        let destination = tempdir().unwrap();
        let id = Uuid::new_v4().to_string();
        let pdfs = project_with_large_pdfs(storage.path(), &id);
        backup_at(storage.path(), &id, destination.path(), 10, at(1)).unwrap();
        backup_at(storage.path(), &id, destination.path(), 10, at(2)).unwrap();
        let before = dated_folders(destination.path(), &id);
        assert_eq!(before.len(), 2);

        let locked = storage.path().join(&id).join("attachments").join(&pdfs[1].0);
        fs::set_permissions(&locked, fs::Permissions::from_mode(0o000)).unwrap();
        let result = backup_at(storage.path(), &id, destination.path(), 10, at(3));
        fs::set_permissions(&locked, fs::Permissions::from_mode(0o644)).unwrap();

        assert!(result.is_err());
        assert_eq!(dated_folders(destination.path(), &id), before);
        for name in &before {
            let folder = destination.path().join(format!("Big PDFs ({})", &id[..8])).join(name);
            assert!(folder.join(MARKER).is_file(), "{name}");
            for (pdf, length) in &pdfs {
                assert_eq!(fs::metadata(folder.join("attachments").join(pdf)).unwrap().len(), *length);
            }
        }
    }

    #[test]
    fn backup_refuses_destinations_inside_storage() {
        let storage = tempdir().unwrap();
        let id = Uuid::new_v4().to_string();
        project(storage.path(), &id, "Project");
        let destination = storage.path().join("backups");
        fs::create_dir_all(&destination).unwrap();

        assert!(backup_at(storage.path(), &id, &destination, 10, at(1))
            .unwrap_err()
            .contains("outside"));
        assert!(fs::read_dir(&destination).unwrap().next().is_none());
    }

    #[test]
    fn backup_refuses_the_filesystem_root_and_home_folder() {
        let storage = tempdir().unwrap();
        assert!(checked_folder(storage.path(), Path::new("/"))
            .unwrap_err()
            .contains("of its own"));

        let home = PathBuf::from(std::env::var_os("HOME").expect("HOME is set for tests"));
        assert!(checked_folder(storage.path(), &home)
            .unwrap_err()
            .contains("of its own"));
    }

    #[test]
    fn backup_refuses_a_folder_that_contains_the_home_folder() {
        let storage = tempdir().unwrap();
        let home = PathBuf::from(std::env::var_os("HOME").expect("HOME is set for tests"));
        let parent = home.parent().expect("home has a parent folder");
        assert!(checked_folder(storage.path(), parent)
            .unwrap_err()
            .contains("of its own"));
    }

    #[test]
    fn backup_twice_with_the_same_time_makes_two_backups_and_keeps_the_first() {
        let (storage, destination, id) = seeded("Project");

        let first = backup_at(storage.path(), &id, destination.path(), 10, at(1)).unwrap();
        let names = ["project.json", "manuscript.txt", "fragments.txt", MARKER];
        let before = names.map(|name| fs::read(first.join(name)).unwrap());
        let second = backup_at(storage.path(), &id, destination.path(), 10, at(1)).unwrap();

        assert_ne!(first, second);
        assert!(first.is_dir() && second.is_dir());
        assert_eq!(names.map(|name| fs::read(first.join(name)).unwrap()), before);
        let listed = list_backups_at(storage.path(), &id, destination.path()).unwrap();
        let paths = listed.iter().map(|item| item.path.clone()).collect::<Vec<_>>();
        assert_eq!(listed.len(), 2);
        assert!(paths.contains(&first.display().to_string()));
        assert!(paths.contains(&second.display().to_string()));
    }

    #[cfg(unix)]
    #[test]
    fn a_pruning_error_after_a_good_backup_does_not_fail_the_backup() {
        use std::os::unix::fs::PermissionsExt;
        let (storage, destination, id, oldest) = backup_with_files();
        for day in 2..=5 {
            backup_at(storage.path(), &id, destination.path(), 5, at(day)).unwrap();
        }
        // The oldest backup cannot be deleted: its folder is read-only.
        fs::set_permissions(&oldest, fs::Permissions::from_mode(0o500)).unwrap();

        let result = backup_at(storage.path(), &id, destination.path(), 5, at(6));
        fs::set_permissions(&oldest, fs::Permissions::from_mode(0o700)).unwrap();

        let made = result.expect("the backup exists, so it must be reported as made");
        assert!(made.join("project.json").is_file());
        assert_eq!(read_backup_at(&oldest).unwrap().files.len(), 2, "the old copy was half removed");
    }

    #[cfg(target_os = "macos")]
    #[test]
    fn an_old_copy_that_is_only_half_removed_is_not_listed() {
        use std::os::unix::ffi::OsStrExt;
        let (storage, destination, id, oldest) = backup_with_files();
        for day in 2..=5 {
            backup_at(storage.path(), &id, destination.path(), 5, at(day)).unwrap();
        }
        // A folder is removed in its own order. Lock what comes just before the marker, with at
        // least one file before that, so that the removal stops halfway whatever the order is.
        let names = || -> Vec<_> {
            fs::read_dir(&oldest).unwrap().map(|entry| entry.unwrap().file_name()).collect()
        };
        let locked = (0..200)
            .find_map(|n| {
                let names = names();
                let marker = names.iter().position(|name| name == MARKER).unwrap();
                if marker >= 2 {
                    return Some(oldest.join(&names[marker - 1]));
                }
                fs::write(oldest.join(format!("note-{n}.txt")), "").unwrap();
                None
            })
            .unwrap();
        let path = std::ffi::CString::new(locked.as_os_str().as_bytes()).unwrap();
        let whole = names().len();
        assert_eq!(unsafe { libc::chflags(path.as_ptr(), libc::UF_IMMUTABLE) }, 0);

        let made = backup_at(storage.path(), &id, destination.path(), 5, at(6));
        assert_eq!(unsafe { libc::chflags(path.as_ptr(), 0) }, 0);

        let left = names().len();
        assert!(0 < left && left < whole, "{left} of {whole} left: not a half-removed copy");
        let listed = list_backups_at(storage.path(), &id, destination.path()).unwrap();
        assert!(
            listed.iter().all(|item| Path::new(&item.path) != oldest),
            "a half-removed copy was listed"
        );
        assert_eq!(read_backup_at(&oldest).unwrap_err(), NOT_A_BACKUP);
        assert!(made.unwrap().join(MARKER).is_file());
    }

    /// Every name under `dir` with its size and time, without following links.
    fn tree(dir: &Path) -> Vec<(PathBuf, u64, std::time::SystemTime)> {
        let mut all = Vec::new();
        let mut stack = vec![dir.to_path_buf()];
        while let Some(path) = stack.pop() {
            let meta = fs::symlink_metadata(&path).unwrap();
            if meta.is_dir() {
                stack.extend(fs::read_dir(&path).unwrap().map(|entry| entry.unwrap().path()));
            }
            all.push((path, meta.len(), meta.modified().unwrap()));
        }
        all.sort();
        all
    }

    #[test]
    fn the_default_folder_is_made_inside_documents_and_stays_the_same() {
        let storage = tempdir().unwrap();
        let documents = tempdir().unwrap();
        let expected = documents.path().canonicalize().unwrap().join("Writing Software Backups");

        let first = default_folder_in(storage.path(), documents.path(), None).unwrap();

        assert_eq!(first, expected);
        assert!(first.is_dir());
        let again = default_folder_in(storage.path(), documents.path(), None).unwrap();
        assert_eq!(again, first);
    }

    #[cfg(unix)]
    #[test]
    fn a_rehearsal_refuses_documents_outside_it_and_makes_nothing() {
        let storage = tempdir().unwrap();
        let rehearsal = tempdir().unwrap();
        let outside = tempdir().unwrap();
        let documents = outside.path().join("Documents");
        fs::create_dir(&documents).unwrap();
        fs::write(documents.join("keep.txt"), "not ours").unwrap();
        let link = rehearsal.path().join("Documents");
        std::os::unix::fs::symlink(&documents, &link).unwrap();
        let root = Some(rehearsal.path().as_os_str());
        let before = tree(outside.path());

        for led_out in [&documents, &link] {
            assert!(default_folder_in(storage.path(), led_out, root)
                .unwrap_err()
                .contains("rehearsal"));
        }

        assert_eq!(tree(outside.path()), before);
    }

    #[test]
    fn a_rehearsal_allows_only_what_is_inside_it() {
        let storage = tempdir().unwrap();
        let rehearsal = tempdir().unwrap();
        let outside = tempdir().unwrap();
        let root = Some(rehearsal.path().as_os_str());
        let documents = rehearsal.path().join("home").join("Documents");

        assert!(default_folder_in(storage.path(), &documents, root).unwrap().is_dir());
        assert!(default_folder_in(storage.path(), outside.path(), None).unwrap().is_dir());

        // The projects folder is asked about the same way at start-up, before it exists.
        let projects = Path::new("Library").join("com.folio.writing").join("projects");
        assert_eq!(inside_rehearsal(root, &rehearsal.path().join(&projects)), Ok(()));
        assert!(inside_rehearsal(root, &outside.path().join(&projects)).is_err());
        assert_eq!(inside_rehearsal(None, &outside.path().join(&projects)), Ok(()));
        assert!(!outside.path().join("Library").exists());
        // A part that steps back up, and a rehearsal folder that is not there, allow nothing.
        assert!(inside_rehearsal(root, &rehearsal.path().join("missing/../../x")).is_err());
        let gone = rehearsal.path().join("gone");
        assert!(inside_rehearsal(Some(gone.as_os_str()), &documents).is_err());
    }

    #[cfg(unix)]
    #[test]
    fn a_link_in_place_of_the_default_folder_is_refused() {
        let storage = tempdir().unwrap();
        let target = tempdir().unwrap();
        fs::write(target.path().join("keep.txt"), "not ours").unwrap();
        let before = tree(target.path());
        let nowhere = target.path().join("nowhere");

        for leads_to in [target.path(), nowhere.as_path()] {
            let documents = tempdir().unwrap();
            let link = documents.path().join("Writing Software Backups");
            std::os::unix::fs::symlink(leads_to, &link).unwrap();
            assert!(default_folder_in(storage.path(), documents.path(), None).is_err());
        }

        assert_eq!(tree(target.path()), before);
        assert!(!nowhere.exists());
    }

    #[test]
    fn a_smoke_run_gets_its_own_folder_instead_of_documents() {
        let storage = tempdir().unwrap();
        let documents = tempdir().unwrap();
        let smoke = tempdir().unwrap();

        let made = default_folder_for(
            storage.path(),
            Some(documents.path().to_path_buf()),
            Some(smoke.path().as_os_str()),
            None,
        )
        .unwrap();

        assert_eq!(made, smoke.path().canonicalize().unwrap().join("backups"));
        assert!(fs::read_dir(documents.path()).unwrap().next().is_none());
        assert!(default_folder_for(storage.path(), None, None, None)
            .unwrap_err()
            .contains("Documents"));
    }

    #[test]
    fn a_backup_or_a_listing_never_makes_the_folder_it_is_given() {
        let (storage, destination, id) = seeded("Project");
        let missing = destination.path().join("Writing Software Backups");

        assert!(backup_at(storage.path(), &id, &missing, 10, at(1)).is_err());
        assert!(list_backups_at(storage.path(), &id, &missing).is_err());

        assert!(!missing.exists());
    }

    #[test]
    fn a_save_and_a_mirror_pass_in_the_middle_of_a_copy_never_mix_two_revisions() {
        use std::sync::{
            atomic::{AtomicBool, AtomicI64, Ordering},
            mpsc, Arc,
        };
        use std::time::Duration;
        let _alone = ONE_AT_A_TIME.lock().unwrap_or_else(|e| e.into_inner());
        let storage = tempdir().unwrap();
        let destination = tempdir().unwrap();
        let id = Uuid::new_v4().to_string();
        let source = project(storage.path(), &id, "Essay").canonicalize().unwrap();
        let store = crate::Store::new(storage.path().to_path_buf()).unwrap();
        let first = store.read(&id).unwrap();
        let state = Arc::new(crate::State(Mutex::new(store), Mutex::new(()), Default::default()));
        let revision = Arc::new(AtomicI64::new(first.revision));
        let save = {
            let (state, revision) = (state.clone(), revision.clone());
            move || {
                let mut next = first.clone();
                next.revision = revision.fetch_add(1, Ordering::SeqCst) + 1;
                next.entries[0].text = format!("Words of revision {}.", next.revision);
                // Held for the save alone: a backup never keeps the store lock while it copies.
                state.0.lock().unwrap().save(&next).unwrap();
            }
        };
        save();
        let copied = revision.load(Ordering::SeqCst);

        let passed_during_copy = Arc::new(AtomicBool::new(false));
        let (done, pass_done) = mpsc::channel();
        let (hook_state, hook_passed) = (state.clone(), passed_during_copy.clone());
        let mut passed = false;
        AFTER_READ.with(|hook| {
            *hook.borrow_mut() = Some(Box::new(move |path: &Path| {
                if path == source.join("project.json") {
                    // The writer's save lands and the 3 second thread starts its pass right here.
                    save();
                    let (state, done) = (hook_state.clone(), done.clone());
                    std::thread::spawn(move || {
                        crate::sync_mirrors(&state, None).unwrap();
                        let _ = done.send(());
                    });
                    passed |= pass_done.recv_timeout(Duration::from_millis(400)).is_ok();
                } else if path.starts_with(source.join("attachments")) {
                    // By now the backup is writing to its own disk, and that must not hold a pass up.
                    passed = passed || pass_done.recv_timeout(Duration::from_secs(10)).is_ok();
                    hook_passed.store(passed, Ordering::SeqCst);
                }
            }));
        });
        let made = backup_from(&state, &id, destination.path(), 10, at(1));
        AFTER_READ.with(|hook| *hook.borrow_mut() = None);
        let made = made.unwrap();

        let json: serde_json::Value =
            serde_json::from_slice(&fs::read(made.join("project.json")).unwrap()).unwrap();
        let revision_copied = json["revision"].as_i64().unwrap();
        let manuscript = fs::read_to_string(made.join("manuscript.txt")).unwrap();
        assert!(
            manuscript.contains(&format!("Words of revision {revision_copied}.")),
            "project.json is revision {revision_copied}, manuscript.txt says: {manuscript}"
        );
        assert_eq!(revision_copied, copied);
        assert!(
            passed_during_copy.load(Ordering::SeqCst),
            "a mirror pass waited for the backup's own disk"
        );
    }

    /// Tests that start a backup quit may wait for: there is one such count for the whole app.
    static ONE_AT_A_TIME: Mutex<()> = Mutex::new(());

    /// A project one save ahead of its readable files, and the state the app would hold.
    fn state_of(root: &Path, id: &str) -> std::sync::Arc<crate::State> {
        let mut store = crate::Store::new(root.to_path_buf()).unwrap();
        let mut next = store.read(id).unwrap();
        next.revision += 1;
        store.save(&next).unwrap();
        std::sync::Arc::new(crate::State(Mutex::new(store), Mutex::new(()), Default::default()))
    }

    fn mirrored_revision(root: &Path, id: &str) -> i64 {
        copied_header(&root.join(id)).unwrap().revision
    }

    /// Runs `work` once, on the backup's own thread, when it has read its first attachment.
    fn backup_in_a_thread(
        state: &std::sync::Arc<crate::State>,
        id: &str,
        folder: &Path,
        keep: usize,
        now: DateTime<Utc>,
        work: impl FnOnce() + Send + 'static,
    ) -> std::thread::JoinHandle<Result<PathBuf>> {
        let (state, id, folder) = (state.clone(), id.to_owned(), folder.to_path_buf());
        std::thread::spawn(move || {
            let mut work = Some(work);
            AFTER_READ.with(|hook| {
                *hook.borrow_mut() = Some(Box::new(move |path: &Path| {
                    if path.parent().is_some_and(|dir| dir.ends_with("attachments")) {
                        if let Some(work) = work.take() {
                            work();
                        }
                    }
                }));
            });
            backup_from(&state, &id, &folder, keep, now)
        })
    }

    /// Quit's own part, on another thread so that a wait without an end fails instead of hanging.
    fn quit_within(
        state: &std::sync::Arc<crate::State>,
        limit: std::time::Duration,
        patience: std::time::Duration,
    ) -> Option<Result<()>> {
        let (done, answer) = std::sync::mpsc::channel();
        let state = state.clone();
        std::thread::spawn(move || {
            let _ = done.send(crate::finish_writing(&state, limit));
        });
        answer.recv_timeout(patience).ok()
    }

    /// A pipe nobody reads: opening it to write waits for good, as a dead disk does.
    #[cfg(unix)]
    fn dead_disk(dir: &Path) -> PathBuf {
        use std::os::unix::ffi::OsStrExt;
        let pipe = dir.join("disk");
        let name = std::ffi::CString::new(pipe.as_os_str().as_bytes()).unwrap();
        assert_eq!(unsafe { libc::mkfifo(name.as_ptr(), 0o600) }, 0);
        pipe
    }

    /// The disk answers again, for as long as the answer is kept.
    #[cfg(unix)]
    fn disk_answers(pipe: &Path) -> File {
        use std::os::unix::fs::OpenOptionsExt;
        OpenOptions::new().read(true).custom_flags(libc::O_NONBLOCK).open(pipe).unwrap()
    }

    #[cfg(unix)]
    #[test]
    fn a_second_start_gets_the_library_while_a_copy_of_the_first_still_hangs() {
        use std::{os::fd::AsRawFd, time::Duration};
        let _alone = ONE_AT_A_TIME.lock().unwrap_or_else(|e| e.into_inner());
        let (storage, destination, id) = seeded("Project");
        let pipes = tempdir().unwrap();
        let state = state_of(storage.path(), &id);
        let open = || File::create(storage.path().join(".personal-word-instance.lock")).unwrap();
        let takes = |file: &File| unsafe { libc::flock(file.as_raw_fd(), libc::LOCK_EX | libc::LOCK_NB) } == 0;
        let first = crate::InstanceLock(open());
        assert!(takes(&first.0));
        let second = open();
        assert!(!takes(&second));

        let pipe = dead_disk(pipes.path());
        let (reached, stuck) = std::sync::mpsc::channel();
        let disk = pipe.clone();
        let backup = backup_in_a_thread(&state, &id, destination.path(), 5, at(1), move || {
            reached.send(()).unwrap();
            drop(OpenOptions::new().write(true).open(disk));
        });
        stuck.recv_timeout(Duration::from_secs(10)).unwrap();
        // A save no pass has copied yet, so that a late pass would have something to write.
        {
            let mut store = state.0.lock().unwrap();
            let mut next = store.read(&id).unwrap();
            next.revision += 1;
            store.save(&next).unwrap();
        }

        // While a pass or a save is at work the library is kept, and nobody waits.
        let pass = state.1.lock().unwrap();
        crate::close_library(&state, &first);
        assert!(!takes(&second), "released during a mirror pass");
        drop(pass);
        let save = state.0.lock().unwrap();
        crate::close_library(&state, &first);
        assert!(!takes(&second), "released during a save");
        drop(save);

        crate::close_library(&state, &first);
        assert!(takes(&second), "the library stayed taken");
        assert!(!backup.is_finished());

        // The first process can write there no more, not even when its disk answers again.
        let before = tree(storage.path());
        let (done, wrote) = std::sync::mpsc::channel();
        let late = state.clone();
        std::thread::spawn(move || {
            let _ = done.send(crate::sync_mirrors(&late, None));
        });
        let answer = disk_answers(&pipe);
        backup.join().unwrap().unwrap();
        drop(answer);
        assert!(wrote.recv_timeout(Duration::from_millis(500)).is_err(), "a late pass got through");
        assert_eq!(tree(storage.path()), before, "the first process wrote after the release");
    }

    #[cfg(unix)]
    #[test]
    fn quitting_goes_on_without_a_backup_whose_disk_never_answers() {
        use std::time::Duration;
        let _alone = ONE_AT_A_TIME.lock().unwrap_or_else(|e| e.into_inner());
        let (storage, destination, id) = seeded("Project");
        let pipes = tempdir().unwrap();
        let older: Vec<PathBuf> = (1..=5)
            .map(|day| backup_at(storage.path(), &id, destination.path(), 5, at(day)).unwrap())
            .collect();
        let before: Vec<_> = older.iter().map(|copy| tree(copy)).collect();
        let state = state_of(storage.path(), &id);

        let pipe = dead_disk(pipes.path());
        let (reached, stuck) = std::sync::mpsc::channel();
        let disk = pipe.clone();
        let backup = backup_in_a_thread(&state, &id, destination.path(), 5, at(6), move || {
            reached.send(()).unwrap();
            drop(OpenOptions::new().write(true).open(disk));
        });
        stuck.recv_timeout(Duration::from_secs(10)).unwrap();
        // One more save, so that quit has readable copies of its own to finish.
        let last = {
            let mut store = state.0.lock().unwrap();
            let mut next = store.read(&id).unwrap();
            next.revision += 1;
            store.save(&next).unwrap();
            next.revision
        };

        let answer = quit_within(&state, Duration::from_millis(300), Duration::from_secs(3));

        // What the next launch would find.
        let mirrored = mirrored_revision(storage.path(), &id);
        let listed = list_backups_at(storage.path(), &id, destination.path()).unwrap();
        let project_folder = older[0].parent().unwrap();
        let unfinished = fs::read_dir(project_folder)
            .unwrap()
            .map(|entry| entry.unwrap().path())
            .find(|path| !older.contains(path))
            .unwrap();
        let unfinished_marker = unfinished.join(MARKER).exists();
        let restored = read_backup_at(&unfinished);
        let fresh = backup_at(storage.path(), &id, destination.path(), 10, at(6));

        // The disk answers again after quit gave up and before the app is gone.
        let reader = disk_answers(&pipe);
        let late = backup.join().unwrap();
        drop(reader);

        assert_eq!(answer, Some(Ok(())), "quit waited for a disk that never answers");
        assert_eq!(mirrored, last, "the readable copies were not finished first");
        let paths: Vec<PathBuf> = listed.iter().map(|item| PathBuf::from(&item.path)).collect();
        assert_eq!(paths, older, "an unfinished folder was listed");
        assert!(!unfinished_marker);
        assert_eq!(restored.unwrap_err(), NOT_A_BACKUP);
        let fresh = fresh.unwrap();
        assert_ne!(fresh, unfinished);
        assert!(fresh.join(MARKER).is_file());
        assert_eq!(read_backup_at(&late.unwrap()).unwrap().files.len(), 2);
        let after: Vec<_> = older.iter().map(|copy| tree(copy)).collect();
        assert_eq!(after, before, "a late backup touched an older copy");
    }

    #[test]
    fn quitting_waits_for_a_slow_backup_that_still_answers() {
        use std::time::{Duration, Instant};
        let _alone = ONE_AT_A_TIME.lock().unwrap_or_else(|e| e.into_inner());
        let (storage, destination, id) = seeded("Project");
        let state = state_of(storage.path(), &id);
        let (reached, slow) = std::sync::mpsc::channel();
        let backup = backup_in_a_thread(&state, &id, destination.path(), 5, at(1), move || {
            reached.send(()).unwrap();
            std::thread::sleep(Duration::from_millis(600));
        });
        slow.recv_timeout(Duration::from_secs(10)).unwrap();

        let asked = Instant::now();
        let answer = quit_within(&state, Duration::from_secs(20), Duration::from_secs(15));
        let waited = asked.elapsed();
        let listed = list_backups_at(storage.path(), &id, destination.path()).unwrap();

        assert_eq!(answer, Some(Ok(())));
        assert_eq!(listed.len(), 1, "quit went on without a backup that was still being written");
        assert!(waited >= Duration::from_millis(300), "{waited:?}");
        assert!(backup.join().unwrap().is_ok());
    }

    #[test]
    fn quitting_stops_when_the_readable_copies_cannot_be_written() {
        let storage = tempdir().unwrap();
        let id = Uuid::new_v4().to_string();
        let dir = project(storage.path(), &id, "Project");
        let state = state_of(storage.path(), &id);
        fs::remove_file(dir.join("manuscript.txt")).unwrap();
        fs::create_dir(dir.join("manuscript.txt")).unwrap();

        let refused = crate::finish_writing(&state, std::time::Duration::from_secs(1));

        assert!(refused.unwrap_err().contains("portable copy failed"));
    }

    #[test]
    fn a_listing_says_which_revision_and_edit_the_newest_copy_holds() {
        let (storage, destination, id) = seeded("Essay");
        backup_at(storage.path(), &id, destination.path(), 10, at(1)).unwrap();
        let newest = backup_at(storage.path(), &id, destination.path(), 10, at(2)).unwrap();
        let revisions = || {
            list_backups_at(storage.path(), &id, destination.path())
                .unwrap()
                .into_iter()
                .map(|item| (item.revision, item.updated_at))
                .collect::<Vec<_>>()
        };

        let edited = "2026-12-01T00:00:00Z".to_string();
        assert_eq!(revisions(), [(None, None), (Some(3), Some(edited))]);
        fs::write(newest.join("project.json"), "{ damaged").unwrap();
        assert_eq!(revisions(), [(None, None), (None, None)]);
    }

    #[test]
    fn a_temporary_file_among_the_attachments_is_not_copied() {
        let (storage, destination, id) = seeded("Essay");
        let source = storage.path().join(&id);
        let stray = format!("{}.folio-{}.tmp", "a".repeat(64), Uuid::new_v4());
        fs::write(source.join("attachments").join(&stray), b"%PDF-half").unwrap();

        let made = backup_at(storage.path(), &id, destination.path(), 10, at(1)).unwrap();

        let mut names: Vec<String> = fs::read_dir(made.join("attachments"))
            .unwrap()
            .map(|entry| entry.unwrap().file_name().to_string_lossy().into_owned())
            .collect();
        names.sort();
        assert_eq!(names.len(), 2, "{names:?}");
        assert!(names.iter().all(|name| is_attachment_name(name)), "{names:?}");
    }

    #[test]
    fn a_whole_quit_with_a_stuck_backup_ends_before_the_watchdog() {
        // The page's limit; src/native/backup.test.ts holds it to the same figure.
        let page = std::time::Duration::from_millis(3_000);
        let own_disk = std::time::Duration::from_secs(1);
        let watchdog = std::time::Duration::from_millis(crate::quit::TIMEOUT_MS);
        assert!(page + QUIT_WAIT + own_disk <= watchdog);
    }

    #[test]
    fn backups_made_under_an_old_title_count_toward_the_number_kept() {
        let storage = tempdir().unwrap();
        let destination = tempdir().unwrap();
        let id = Uuid::new_v4().to_string();
        let mirror = project(storage.path(), &id, "Draft").join("project.json");
        for day in 1..=5 {
            backup_at(storage.path(), &id, destination.path(), 5, at(day)).unwrap();
        }
        let mut renamed: serde_json::Value = serde_json::from_slice(&fs::read(&mirror).unwrap()).unwrap();
        renamed["title"] = "Thesis".into();
        fs::write(&mirror, serde_json::to_vec(&renamed).unwrap()).unwrap();
        let newest = backup_at(storage.path(), &id, destination.path(), 5, at(6)).unwrap();

        let listed = list_backups_at(storage.path(), &id, destination.path()).unwrap();

        assert_eq!(listed.len(), 5, "{listed:#?}");
        // The oldest went, from the folder of the old title.
        assert_eq!(listed[0].made_at, at(2).to_rfc3339_opts(SecondsFormat::Secs, true));
        assert_eq!(listed[4].path, newest.display().to_string());
        // Only the capitals change: the Mac's disk goes on spelling the folder as before.
        renamed["title"] = "thesis".into();
        fs::write(&mirror, serde_json::to_vec(&renamed).unwrap()).unwrap();
        backup_at(storage.path(), &id, destination.path(), 5, at(7)).unwrap();
        assert_eq!(list_backups_at(storage.path(), &id, destination.path()).unwrap().len(), 5);
    }

    #[test]
    fn a_title_that_starts_with_a_period_gets_a_folder_finder_shows() {
        assert_eq!(safe_title(".38 Special"), "38 Special");
        assert_eq!(safe_title("...and then"), "and then");
        assert_eq!(safe_title(" . . hidden "), "hidden");
        assert_eq!(safe_title("..."), "Untitled");
    }

    #[test]
    fn backup_rejects_unsupported_retention_counts() {
        let (storage, destination, id) = seeded("Project");

        assert!(backup_at(storage.path(), &id, destination.path(), 3, at(1))
            .unwrap_err()
            .contains("5, 10 or 30"));
    }

    #[cfg(unix)]
    #[test]
    fn backup_refuses_to_follow_an_image_symlink() {
        let storage = tempdir().unwrap();
        let destination = tempdir().unwrap();
        let outside = tempdir().unwrap();
        let id = Uuid::new_v4().to_string();
        let dir = project(storage.path(), &id, "Project");
        fs::write(outside.path().join("secret.png"), b"secret").unwrap();
        let attachment = dir.join("attachments").join(attachment_named(&dir, ".png"));
        fs::remove_file(&attachment).unwrap();
        std::os::unix::fs::symlink(outside.path().join("secret.png"), attachment).unwrap();

        assert!(backup_at(storage.path(), &id, destination.path(), 10, at(1)).is_err());
        assert!(fs::read_dir(destination.path()).unwrap().next().is_none());
    }

    #[test]
    fn pruning_removes_only_older_owned_backups_for_this_project() {
        let (storage, destination, id) = seeded("Project");
        for day in 1..=6 {
            backup_at(storage.path(), &id, destination.path(), 5, at(day)).unwrap();
        }
        let unrelated = destination.path().join("Notes").join("2026-12-01 1405");
        fs::create_dir_all(&unrelated).unwrap();
        fs::write(unrelated.join("keep.txt"), "user file").unwrap();

        let backups = list_backups_at(storage.path(), &id, destination.path()).unwrap();
        assert_eq!(backups.len(), 5);
        assert_eq!(backups[0].made_at, "2026-12-02T14:05:00Z");
        assert_eq!(backups[4].made_at, "2026-12-06T14:05:00Z");
        assert_eq!(
            fs::read_to_string(unrelated.join("keep.txt")).unwrap(),
            "user file"
        );
    }

    #[cfg(unix)]
    #[test]
    fn backup_pruning_ignores_unowned_or_misnamed_folders_inside_the_project_folder() {
        let storage = tempdir().unwrap();
        let destination = tempdir().unwrap();
        let outside = tempdir().unwrap();
        let id = Uuid::new_v4().to_string();
        let other_id = Uuid::new_v4().to_string();
        project(storage.path(), &id, "Project");
        let project_folder = destination.path().join(format!("Project ({})", &id[..8]));
        fs::create_dir(&project_folder).unwrap();

        // Every decoy carries a marker OLDER than every real backup, so a pruning check that is
        // missing would make the decoy the first thing deleted.
        let old = Utc.with_ymd_and_hms(2026, 11, 1, 14, 5, 0).unwrap();
        let marker_for = |project_id: &str| {
            serde_json::to_vec(&Marker {
                project_id: project_id.to_owned(),
                made_at: old.to_rfc3339_opts(SecondsFormat::Secs, true),
            })
            .unwrap()
        };
        let missing_marker = project_folder.join("2026-11-01 1405");
        fs::create_dir(&missing_marker).unwrap();
        fs::write(missing_marker.join("keep.txt"), "no marker").unwrap();
        let other_project = project_folder.join("2026-11-02 1405");
        fs::create_dir(&other_project).unwrap();
        fs::write(other_project.join(MARKER), marker_for(&other_id)).unwrap();
        let symlink = project_folder.join("2026-11-03 1405");
        fs::write(outside.path().join(MARKER), marker_for(&id)).unwrap();
        fs::write(outside.path().join("precious.txt"), "outside file").unwrap();
        std::os::unix::fs::symlink(outside.path(), &symlink).unwrap();
        let non_date = project_folder.join("keep this folder");
        fs::create_dir(&non_date).unwrap();
        fs::write(non_date.join(MARKER), marker_for(&id)).unwrap();
        fs::write(non_date.join("keep.txt"), "not a backup name").unwrap();

        for day in 1..=6 {
            backup_at(storage.path(), &id, destination.path(), 5, at(day)).unwrap();
        }

        assert!(missing_marker.join("keep.txt").is_file());
        assert!(other_project.join(MARKER).is_file());
        assert!(symlink.symlink_metadata().unwrap().file_type().is_symlink());
        assert_eq!(
            fs::read_to_string(outside.path().join("precious.txt")).unwrap(),
            "outside file"
        );
        assert!(outside.path().join(MARKER).is_file());
        assert!(non_date.join("keep.txt").is_file());
        // Only the oldest real backup (day 1) was pruned.
        let listed = list_backups_at(storage.path(), &id, destination.path()).unwrap();
        assert_eq!(listed.len(), 5);
        assert_eq!(listed[0].made_at, "2026-12-02T14:05:00Z");
    }

    #[test]
    fn pruning_never_removes_the_backup_made_by_this_call_when_its_clock_is_behind() {
        let (storage, destination, id) = seeded("Project");
        for day in 2..=6 {
            backup_at(storage.path(), &id, destination.path(), 5, at(day)).unwrap();
        }

        let made = backup_at(storage.path(), &id, destination.path(), 5, at(1)).unwrap();

        assert!(made.is_dir());
        assert!(list_backups_at(storage.path(), &id, destination.path())
            .unwrap()
            .iter()
            .any(|backup| backup.path == made.display().to_string()));
    }

    #[test]
    fn backup_history_orders_local_and_legacy_utc_folder_names_by_utc_marker() {
        let (storage, destination, id) = seeded("Project");
        let project_folder = destination.path().join(format!("Project ({})", &id[..8]));
        fs::create_dir(&project_folder).unwrap();
        let before_fallback = Utc.with_ymd_and_hms(2026, 11, 1, 5, 30, 0).unwrap();
        let after_fallback = Utc.with_ymd_and_hms(2026, 11, 1, 6, 30, 0).unwrap();
        let legacy_utc = project_folder.join(before_fallback.format("%Y-%m-%d %H%M").to_string());
        let local = project_folder.join(date_folder(after_fallback));
        let mut named = vec![(&legacy_utc, before_fallback), (&local, after_fallback)];
        let later = (2..=5)
            .map(|day| Utc.with_ymd_and_hms(2026, 11, day, 14, 5, 0).unwrap())
            .collect::<Vec<_>>();
        let later_paths = later
            .iter()
            .map(|time| project_folder.join(date_folder(*time)))
            .collect::<Vec<_>>();
        named.extend(later_paths.iter().zip(later.iter().cloned()));
        for (path, made_at) in named {
            fs::create_dir(path).unwrap();
            fs::write(
                path.join(MARKER),
                serde_json::to_vec(&Marker {
                    project_id: id.clone(),
                    made_at: made_at.to_rfc3339_opts(SecondsFormat::Secs, true),
                })
                .unwrap(),
            )
            .unwrap();
        }

        let backups = list_backups_at(storage.path(), &id, destination.path()).unwrap();
        assert_eq!(backups.len(), 6);
        assert_eq!(backups[0].made_at, "2026-11-01T05:30:00Z");
        assert_eq!(backups[1].made_at, "2026-11-01T06:30:00Z");

        let created = backup_at(
            storage.path(),
            &id,
            destination.path(),
            5,
            Utc.with_ymd_and_hms(2026, 11, 6, 14, 5, 0).unwrap(),
        )
        .unwrap();

        assert!(!legacy_utc.exists());
        assert!(!local.exists());
        assert!(created.is_dir());
        assert_eq!(
            list_backups_at(storage.path(), &id, destination.path())
                .unwrap()
                .len(),
            5
        );
    }
}
