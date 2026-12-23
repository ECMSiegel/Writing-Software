//! Recovery copies set aside as files, so that nothing is removed before a checked copy exists.
use chrono::{DateTime, Local, Utc};
use std::{
    fs::{self, File, OpenOptions},
    io::{ErrorKind, Write},
    path::{Path, PathBuf},
};
use uuid::Uuid;

type Result<T> = std::result::Result<T, String>;
/// Inside the projects folder. Its name is not a project id, so no project listing sees it.
const FOLDER: &str = "recovery-set-aside";
const MAX_COPY_BYTES: usize = if cfg!(test) { 4096 } else { 64 * 1024 * 1024 };

/// Writes `copy` to a new file and answers its path only after reading the same text back.
/// It removes nothing.
#[tauri::command]
pub fn keep_recovery_copy(
    id: String,
    copy: String,
    state: tauri::State<'_, crate::State>,
) -> Result<String> {
    let root = state.0.lock().map_err(err)?.root.clone();
    Ok(keep_at(&root, &id, &copy, Utc::now())?.display().to_string())
}

fn keep_at(root: &Path, id: &str, copy: &str, now: DateTime<Utc>) -> Result<PathBuf> {
    keep_at_with(root, id, copy, now, &|file, bytes| file.write_all(bytes))
}

fn keep_at_with(
    root: &Path,
    id: &str,
    copy: &str,
    now: DateTime<Utc>,
    write: &dyn Fn(&mut File, &[u8]) -> std::io::Result<()>,
) -> Result<PathBuf> {
    if copy.len() > MAX_COPY_BYTES {
        return Err("This recovery copy is too large to keep.".into());
    }
    let folder = root.join(FOLDER).join(folder_name(id));
    fs::create_dir_all(&folder).map_err(err)?;

    let stamp = now.with_timezone(&Local).format("%Y-%m-%d %H%M%S").to_string();
    let mut path = folder.join(format!("{stamp}.json"));
    let mut number = 1;
    let mut file = loop {
        match OpenOptions::new().write(true).create_new(true).open(&path) {
            Ok(file) => break file,
            Err(error) if error.kind() == ErrorKind::AlreadyExists => {
                number += 1;
                path = folder.join(format!("{stamp}-{number}.json"));
            }
            Err(error) => return Err(err(error)),
        }
    };

    let failed = |what: String| format!("The recovery copy at {} {what}", path.display());
    write(&mut file, copy.as_bytes())
        .and_then(|()| file.sync_all())
        // The file's name, and the folders it may have needed, must be on disk too.
        .and_then(|()| {
            path.ancestors()
                .skip(1)
                .take(3)
                .try_for_each(|dir| File::open(dir)?.sync_all())
        })
        .map_err(|error| failed(format!("could not be written: {error}")))?;
    let back = fs::read(&path).map_err(|error| failed(format!("could not be read back: {error}")))?;
    if back != copy.as_bytes() {
        return Err(failed("does not match what was written.".into()));
    }
    Ok(path)
}

/// The project's id, or for anything else a harmless name that says so.
fn folder_name(id: &str) -> String {
    match Uuid::parse_str(id) {
        Ok(id) => id.to_string(),
        Err(_) => {
            let safe = id
                .chars()
                .filter(|c| c.is_ascii_alphanumeric() || *c == '-' || *c == '_')
                .take(40)
                .collect::<String>();
            format!("unknown-{safe}")
        }
    }
}

fn err(error: impl std::fmt::Display) -> String {
    error.to_string()
}

#[cfg(test)]
mod tests {
    use super::*;
    use chrono::TimeZone;
    use tempfile::tempdir;

    fn now() -> DateTime<Utc> {
        Utc.with_ymd_and_hms(2026, 12, 22, 14, 5, 9).unwrap()
    }

    #[test]
    fn every_call_makes_a_new_file_and_overwrites_none() {
        let root = tempdir().unwrap();
        let id = Uuid::new_v4().to_string();

        let first = keep_at(root.path(), &id, "first", now()).unwrap();
        let second = keep_at(root.path(), &id, "second", now()).unwrap();
        let third = keep_at(root.path(), &id, "third", now()).unwrap();

        let stamp = now().with_timezone(&Local).format("%Y-%m-%d %H%M%S").to_string();
        let folder = root.path().join("recovery-set-aside").join(&id);
        assert_eq!(first, folder.join(format!("{stamp}.json")));
        assert_eq!(second, folder.join(format!("{stamp}-2.json")));
        assert_eq!(third, folder.join(format!("{stamp}-3.json")));
        assert_eq!(fs::read_to_string(first).unwrap(), "first");
        assert_eq!(fs::read_to_string(second).unwrap(), "second");
        assert_eq!(fs::read_to_string(third).unwrap(), "third");
    }

    #[test]
    fn an_id_that_is_not_a_project_id_cannot_leave_the_folder() {
        let root = tempdir().unwrap();
        let aside = root.path().join("recovery-set-aside");

        let path = keep_at(root.path(), "../../My id!_x-1", "text", now()).unwrap();
        assert_eq!(path.parent().unwrap(), aside.join("unknown-Myid_x-1"));

        let long = keep_at(root.path(), &"a".repeat(90), "text", now()).unwrap();
        assert_eq!(long.parent().unwrap(), aside.join(format!("unknown-{}", "a".repeat(40))));
    }

    #[test]
    fn a_copy_that_is_too_large_is_refused_and_nothing_is_written() {
        let root = tempdir().unwrap();
        let id = Uuid::new_v4().to_string();

        let result = keep_at(root.path(), &id, &"a".repeat(MAX_COPY_BYTES + 1), now());

        assert!(result.unwrap_err().contains("too large"));
        assert!(fs::read_dir(root.path()).unwrap().next().is_none());
    }

    #[test]
    fn a_copy_that_reads_back_differently_is_an_error_that_names_the_file() {
        let root = tempdir().unwrap();
        let id = Uuid::new_v4().to_string();

        let error = keep_at_with(root.path(), &id, "every word", now(), &|file, bytes| {
            file.write_all(&bytes[..bytes.len() - 1])
        })
        .unwrap_err();

        let folder = root.path().join("recovery-set-aside").join(&id);
        let left = fs::read_dir(folder).unwrap().next().unwrap().unwrap().path();
        assert!(error.contains(&left.display().to_string()), "{error}");
        assert_eq!(fs::read_to_string(left).unwrap(), "every wor");
        let whole = keep_at_with(root.path(), &id, "every word", now(), &|file, bytes| {
            file.write_all(bytes)
        })
        .unwrap();
        assert_eq!(fs::read_to_string(whole).unwrap(), "every word");
    }

    #[test]
    fn set_aside_copies_are_never_taken_for_a_project() {
        let root = tempdir().unwrap();
        let store = crate::Store::new(root.path().to_path_buf()).unwrap();
        // One folder that is listed, so that the comparison is not between two empty lists.
        fs::create_dir(root.path().join(Uuid::new_v4().to_string())).unwrap();
        let before = serde_json::to_value(store.list().unwrap()).unwrap();

        keep_at(root.path(), &Uuid::new_v4().to_string(), "text", now()).unwrap();

        // What the list, search and Recently deleted look for: a project id, with ".deleted" or not.
        assert!(Uuid::parse_str(FOLDER).is_err() && !FOLDER.ends_with(".deleted"));
        assert_eq!(serde_json::to_value(store.list().unwrap()).unwrap(), before);
    }
}
