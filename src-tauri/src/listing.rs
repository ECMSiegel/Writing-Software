//! The list on the Projects page. A project is read again only when its database has moved since its row was read.
use crate::store::{summary, Listing, Summary, SCHEMA_VERSION};
use rusqlite::{Connection, OpenFlags};
use std::{
    collections::HashMap,
    fs,
    os::unix::fs::MetadataExt,
    path::Path,
    sync::{
        atomic::{AtomicUsize, Ordering},
        Mutex,
    },
};
use uuid::Uuid;

type Result<T> = std::result::Result<T, String>;
/// What the disk says of a database and of the side file new writing goes to first: which file it is, its size, and
/// when it was written and changed. A side file with nothing in it counts as none.
type Stamp = [Option<[i64; 6]>; 2];
/// The rows read before, by project. Never more than what is on disk: it may be thrown away at any time.
#[derive(Default)]
pub struct Kept {
    rows: Mutex<HashMap<String, (Stamp, Summary)>>,
    #[cfg(test)]
    opened: Mutex<Vec<String>>,
    #[cfg(test)]
    meanwhile: Mutex<Option<Box<dyn FnOnce() + Send>>>,
}
/// Seconds. Some disks note a file's date only every 2 seconds, so a file written this lately can be written again
/// without a new stamp: its row is read each time.
const SETTLED: i64 = 3;
const READERS: usize = 8;

fn stamp(dir: &Path) -> Stamp {
    let look = |name: &str| {
        let file = fs::metadata(dir.join(name)).ok().filter(|m| m.len() > 0)?;
        Some([file.ino() as i64, file.len() as i64, file.mtime(), file.mtime_nsec(), file.ctime(), file.ctime_nsec()])
    };
    // The side file first. A save moves from there into the database, so the other way round the old database and an
    // emptied side file could be seen together, as if nothing had been saved.
    let side = look("project.sqlite3-wal");
    #[cfg(test)]
    tests::between_looks();
    [look("project.sqlite3"), side]
}
/// Reads a database that nobody has written for a while, without the locks and side files of an ordinary opening.
/// Only for a caller that looks at the stamp again afterwards. None: it needs an ordinary opening.
fn read_still(dir: &Path, id: &str) -> Option<Summary> {
    if dir.join("project.sqlite3-journal").exists() {
        return None;
    }
    let path = dir.join("project.sqlite3").to_str()?.replace('%', "%25").replace('?', "%3f").replace('#', "%23");
    let flags = OpenFlags::SQLITE_OPEN_READ_ONLY | OpenFlags::SQLITE_OPEN_NO_MUTEX | OpenFlags::SQLITE_OPEN_URI;
    let db = Connection::open_with_flags(format!("file:{path}?immutable=1"), flags).ok()?;
    let version: i64 = db.pragma_query_value(None, "user_version", |r| r.get(0)).ok()?;
    if version != SCHEMA_VERSION {
        return None;
    }
    summary(&db, id).ok().filter(|row| row.word_count.is_some())
}
/// `now` (unix seconds) is a time before the call. `opening` reads a row by an ordinary opening, with the store to
/// itself; it answers None when the project's folder is gone.
pub fn list(root: &Path, kept: &Kept, now: i64, opening: impl Fn(&str) -> Option<Result<Summary>> + Sync) -> Result<Listing> {
    // Held to the end: lists are made one after another.
    let mut rows = kept.rows.lock().unwrap_or_else(|e| e.into_inner());
    let mut ids = vec![];
    for item in fs::read_dir(root).map_err(|e| e.to_string())? {
        let item = item.map_err(|e| e.to_string())?;
        let id = item.file_name().to_string_lossy().to_string();
        if Uuid::parse_str(&id).is_ok() && (item.file_type().is_ok_and(|t| t.is_dir()) || item.path().is_dir()) {
            ids.push(id);
        }
    }
    // The row, and the stamp to keep it by.
    let read = |id: &str| -> (Option<Stamp>, Option<Result<Summary>>) {
        let dir = root.join(id);
        let before = stamp(&dir);
        if let Some((_, row)) = rows.get(id).filter(|(stamp, _)| *stamp == before) {
            return (Some(before), Some(Ok(row.clone())));
        }
        #[cfg(test)]
        kept.about_to_read(id);
        let settled = before[0].is_some() && before.iter().flatten().all(|file| file[2].max(file[4]) + SETTLED < now);
        let still = if settled && before[1].is_none() { read_still(&dir, id) } else { None };
        match still.filter(|_| stamp(&dir) == before) {
            Some(row) => (Some(before), Some(Ok(row))),
            None => (None, opening(id)),
        }
    };
    let next = AtomicUsize::new(0);
    let mut found: Vec<_> = std::thread::scope(|scope| {
        let readers: Vec<_> = (0..READERS.min(ids.len()))
            .map(|_| {
                scope.spawn(|| {
                    let mut found = vec![];
                    loop {
                        let at = next.fetch_add(1, Ordering::Relaxed);
                        let Some(id) = ids.get(at) else { return found };
                        found.push((at, read(id)));
                    }
                })
            })
            .collect();
        readers.into_iter().flat_map(|reader| reader.join().expect("a project list reader stopped")).collect()
    });
    found.sort_by_key(|(at, _)| *at);
    rows.clear();
    let mut listing = Listing { projects: vec![], damaged: vec![] };
    for (at, (stamp, row)) in found {
        match row {
            Some(Ok(row)) => {
                if let Some(stamp) = stamp {
                    rows.insert(ids[at].clone(), (stamp, row.clone()));
                }
                listing.projects.push(row);
            }
            Some(Err(_)) => listing.damaged.push(ids[at].clone()),
            None => {}
        }
    }
    listing.projects.sort_by(|a, b| b.updated_at.cmp(&a.updated_at));
    listing.damaged.sort();
    Ok(listing)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::store::{Entry, Project, Store};
    use rusqlite::Connection;
    use std::{cell::RefCell, sync::atomic::AtomicBool};

    thread_local!(static BETWEEN: RefCell<Option<Box<dyn FnOnce()>>> = const { RefCell::new(None) });
    /// Does what a test wants done between the looks at the two files.
    pub(super) fn between_looks() {
        if let Some(act) = BETWEEN.take() {
            act();
        }
    }

    impl Kept {
        /// Notes the project, and does what a test wants done just before it is read.
        pub(super) fn about_to_read(&self, id: &str) {
            self.opened.lock().unwrap().push(id.into());
            if let Some(act) = self.meanwhile.lock().unwrap().take() {
                act();
            }
        }
    }
    /// Late enough for every file written so far to count as settled.
    fn later() -> i64 {
        chrono::Utc::now().timestamp() + 60
    }
    fn project(n: usize) -> Project {
        let entry = |kind: &str, text: String| Entry {
            id: Uuid::new_v4().to_string(),
            kind: kind.into(),
            title: "Part".into(),
            content: serde_json::json!({"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"not counted"}]}]}),
            text,
            updated_at: "2026-10-14".into(),
            origin: None,
            extra: Default::default(),
        };
        let entries = vec![entry("section", "one ".repeat(n)), entry("section", "two\u{3000}more".into()), entry("fragment", "left out".into())];
        Project {
            id: Uuid::new_v4().to_string(),
            title: format!("{n}"),
            created_at: "2026-10-14".into(),
            updated_at: format!("2026-10-14T00:{:02}", n % 7),
            revision: 1,
            order: entries[..2].iter().map(|e| e.id.clone()).collect(),
            entries,
            extra: Default::default(),
        }
    }
    /// The list as it was before rows were remembered: every project by an ordinary opening, in the folder's order.
    fn plain(store: &Store) -> serde_json::Value {
        let mut listing = Listing { projects: vec![], damaged: vec![] };
        for item in fs::read_dir(&store.root).unwrap() {
            let id = item.unwrap().file_name().into_string().unwrap();
            if Uuid::parse_str(&id).is_err() {
                continue;
            }
            match store.row(&id) {
                Some(Ok(row)) => listing.projects.push(row),
                Some(Err(_)) => listing.damaged.push(id),
                None => {}
            }
        }
        listing.projects.sort_by(|a, b| b.updated_at.cmp(&a.updated_at));
        listing.damaged.sort();
        serde_json::to_value(listing).unwrap()
    }
    /// The projects a list had to open, after checking that it is the list as it always was.
    fn opened(store: &Store, kept: &Kept, now: i64) -> Vec<String> {
        kept.opened.lock().unwrap().clear();
        let listing = list(&store.root, kept, now, |id| store.row(id)).unwrap();
        assert_eq!(serde_json::to_value(listing).unwrap(), plain(store));
        let mut ids = kept.opened.lock().unwrap().clone();
        ids.sort();
        ids
    }
    fn database(store: &Store, id: &str) -> std::path::PathBuf {
        store.root.join(id).join("project.sqlite3")
    }

    #[test]
    fn only_a_project_that_moved_is_opened_again() {
        let t = tempfile::tempdir().unwrap();
        // A folder name that means something in a database address.
        let mut store = Store::new(t.path().join("50%20 #1?a=b é")).unwrap();
        let mut projects: Vec<Project> = (0..30).map(project).collect();
        for p in &projects {
            store.save(p).unwrap();
        }
        let kept = Kept::default();
        let none: Vec<String> = vec![];
        let mut all: Vec<String> = projects.iter().map(|p| p.id.clone()).collect();
        all.sort();
        assert_eq!(opened(&store, &kept, later()), all, "the first list reads every project");
        assert_eq!(opened(&store, &kept, later()), none, "nothing changed");
        // One save.
        let p = &mut projects[4];
        p.revision += 1;
        p.title = "Renamed".into();
        p.updated_at = "2026-10-15".into();
        p.entries[0].text.push_str(" and more");
        store.save(p).unwrap();
        assert_eq!(opened(&store, &kept, later()), [p.id.clone()]);
        assert_eq!(opened(&store, &kept, later()), none);
        // Opening a project, a named version and a search's side files change nothing the list shows.
        store.load(&projects[5].id).unwrap();
        store.read_only(&projects[6].id).unwrap().query_row("SELECT id FROM project", [], |_| Ok(())).unwrap();
        assert_eq!(opened(&store, &kept, later()), none);
        // One more, one gone, and that one back.
        let new = project(31);
        store.save(&new).unwrap();
        assert_eq!(opened(&store, &kept, later()), [new.id.clone()]);
        store.delete(&new.id).unwrap();
        assert_eq!(opened(&store, &kept, later()), none);
        fs::rename(store.root.join(format!("{}.deleted", new.id)), store.root.join(&new.id)).unwrap();
        assert_eq!(opened(&store, &kept, later()), [new.id.clone()]);
        // A damaged project is looked at every time, and so is one without a database.
        let whole = fs::read(database(&store, &new.id)).unwrap();
        fs::write(database(&store, &new.id), &vec![7; whole.len()]).unwrap();
        for _ in 0..2 {
            assert_eq!(opened(&store, &kept, later()), [new.id.clone()]);
        }
        fs::remove_file(database(&store, &new.id)).unwrap();
        assert_eq!(opened(&store, &kept, later()), [new.id.clone()]);
        fs::write(database(&store, &new.id), whole).unwrap();
        assert_eq!(opened(&store, &kept, later()), [new.id.clone()]);
        assert_eq!(opened(&store, &kept, later()), none);
    }
    #[test]
    fn a_change_from_outside_with_the_same_date_and_size_is_seen() {
        let t = tempfile::tempdir().unwrap();
        let mut store = Store::new(t.path().into()).unwrap();
        let mut p = project(12);
        store.save(&p).unwrap();
        let kept = Kept::default();
        opened(&store, &kept, later());
        let path = database(&store, &p.id);
        let before = fs::metadata(&path).unwrap();
        // The same project written elsewhere, with a title of the same length.
        let other = tempfile::tempdir().unwrap();
        p.title = "21".into();
        let mut elsewhere = Store::new(other.path().into()).unwrap();
        elsewhere.save(&p).unwrap();
        let bytes = fs::read(database(&elsewhere, &p.id)).unwrap();
        assert_eq!(bytes.len() as u64, before.len());
        fs::write(&path, bytes).unwrap();
        fs::File::options().write(true).open(&path).unwrap().set_modified(before.modified().unwrap()).unwrap();
        assert_eq!(fs::metadata(&path).unwrap().modified().unwrap(), before.modified().unwrap());
        assert_eq!(opened(&store, &kept, later()), [p.id.clone()]);
    }
    #[test]
    fn a_project_written_a_moment_ago_is_read_each_time() {
        let t = tempfile::tempdir().unwrap();
        let mut store = Store::new(t.path().into()).unwrap();
        let p = project(3);
        store.save(&p).unwrap();
        let kept = Kept::default();
        let written = fs::metadata(database(&store, &p.id)).unwrap().ctime();
        // Kept only from a list that began when the file's date was sure to change with the next writing.
        for now in [written, written, written + SETTLED] {
            assert_eq!(opened(&store, &kept, now), [p.id.clone()]);
        }
        assert_eq!(opened(&store, &kept, written + SETTLED + 1), [p.id.clone()]);
        assert!(opened(&store, &kept, written).is_empty());
    }
    #[test]
    fn older_newer_and_cut_off_databases_go_the_ordinary_way() {
        let t = tempfile::tempdir().unwrap();
        let mut store = Store::new(t.path().into()).unwrap();
        let [older, newer, cut] = [1, 2, 3].map(project);
        for p in [&older, &newer, &cut] {
            store.save(p).unwrap();
        }
        let old = Connection::open(database(&store, &older.id)).unwrap();
        old.execute_batch("DROP TABLE assets; PRAGMA user_version=2;").unwrap();
        drop(old);
        Connection::open(database(&store, &newer.id)).unwrap().pragma_update(None, "user_version", 99).unwrap();
        // A crash leaves the last save in the side file only.
        let db = Connection::open(database(&store, &cut.id)).unwrap();
        db.execute_batch("PRAGMA wal_autocheckpoint=0; UPDATE project SET data=replace(data,'\"title\":\"3\"','\"title\":\"Last save\"');").unwrap();
        let left = ["project.sqlite3", "project.sqlite3-wal"].map(|name| (name, fs::read(store.root.join(&cut.id).join(name)).unwrap()));
        drop(db);
        for (name, bytes) in left {
            fs::write(store.root.join(&cut.id).join(name), bytes).unwrap();
        }
        let kept = Kept::default();
        let listing = list(&store.root, &kept, later(), |id| store.row(id)).unwrap();
        assert!(store.root.join(&older.id).join("before-images.sqlite3").is_file(), "brought up to date by the list");
        assert_eq!(listing.damaged, [newer.id.clone()]);
        assert!(listing.projects.iter().any(|row| row.title == "Last save"));
        opened(&store, &kept, later());
        assert_eq!(opened(&store, &kept, later()), [newer.id]);
    }
    #[test]
    fn a_list_leaves_nothing_in_the_project_folders() {
        let t = tempfile::tempdir().unwrap();
        let mut store = Store::new(t.path().into()).unwrap();
        let p = project(5);
        store.save(&p).unwrap();
        let names = || {
            let mut names: Vec<_> = fs::read_dir(store.root.join(&p.id)).unwrap().map(|e| e.unwrap().file_name()).collect();
            names.sort();
            names
        };
        let (before, touched) = (names(), stamp(&store.root.join(&p.id)));
        let listing = list(&store.root, &Kept::default(), later(), |_| panic!("no ordinary opening")).unwrap();
        assert_eq!((listing.projects[0].word_count, listing.projects[0].section_count), (Some(7), Some(2)));
        assert_eq!((names(), stamp(&store.root.join(&p.id))), (before, touched));
    }
    #[test]
    fn a_save_that_reaches_the_database_between_the_two_looks_is_seen() {
        let t = tempfile::tempdir().unwrap();
        let mut store = Store::new(t.path().into()).unwrap();
        let p = project(5);
        store.save(&p).unwrap();
        let dir = t.path().join(&p.id);
        let kept = stamp(&dir);
        // The save is in the side file until the last one to hold the database lets go of it.
        let last = Connection::open(database(&store, &p.id)).unwrap();
        last.execute_batch("PRAGMA wal_autocheckpoint=0; UPDATE project SET data=replace(data,'\"title\":\"5\"','\"title\":\"6\"');").unwrap();
        let saved = stamp(&dir);
        assert!(saved[0] == kept[0] && saved[1].is_some());
        BETWEEN.set(Some(Box::new(move || drop(last))));
        assert_ne!(stamp(&dir), kept, "the old row would be shown");
        let settled = stamp(&dir);
        assert!(settled[0] != kept[0] && settled[1].is_none());
    }
    #[test]
    fn a_reading_that_a_save_overtook_is_thrown_away() {
        let t = tempfile::tempdir().unwrap();
        let store = std::sync::Arc::new(Mutex::new(Store::new(t.path().into()).unwrap()));
        let mut p = project(5);
        store.lock().unwrap().save(&p).unwrap();
        let (kept, openings, id) = (Kept::default(), AtomicUsize::new(0), p.id.clone());
        let saving = store.clone();
        // The save lands after the list has looked at the file's dates and before it has read the row.
        *kept.meanwhile.lock().unwrap() = Some(Box::new(move || {
            p.revision += 1;
            p.title = "Saved meanwhile".into();
            saving.lock().unwrap().save(&p).unwrap();
        }));
        let made = || {
            list(t.path(), &kept, later(), |id| {
                openings.fetch_add(1, Ordering::SeqCst);
                store.lock().unwrap().row(id)
            })
            .unwrap()
        };
        assert_eq!(made().projects[0].title, "Saved meanwhile");
        assert_eq!(openings.load(Ordering::SeqCst), 1, "read again by an ordinary opening");
        assert!(kept.rows.lock().unwrap().is_empty(), "and not kept by dates that were already old");
        made();
        assert_eq!((openings.load(Ordering::SeqCst), kept.opened.lock().unwrap().clone()), (1, vec![id.clone(), id]));
    }
    /// Saves, deletions and restores beside the list: each row is one saved revision, never older than the last save
    /// before the list began, and a project on its way out or back is never called damaged.
    #[test]
    fn a_list_beside_saves_shows_whole_and_current_rows() {
        let t = tempfile::tempdir().unwrap();
        let mut p = project(1);
        let mut moving = project(500);
        moving.title = "moving".into();
        let store = Mutex::new(Store::new(t.path().into()).unwrap());
        store.lock().unwrap().save(&p).unwrap();
        store.lock().unwrap().save(&moving).unwrap();
        let (saved, done) = (AtomicUsize::new(1), AtomicBool::new(false));
        let id = p.id.clone();
        std::thread::scope(|scope| {
            scope.spawn(|| {
                for n in 2..150 {
                    p.revision += 1;
                    p.title = format!("{n}");
                    p.entries[0].text = "one ".repeat(n);
                    store.lock().unwrap().save(&p).unwrap();
                    saved.store(n, Ordering::SeqCst);
                    std::thread::sleep(std::time::Duration::from_millis(n as u64 % 5));
                }
                done.store(true, Ordering::SeqCst);
            });
            scope.spawn(|| {
                while !done.load(Ordering::SeqCst) {
                    store.lock().unwrap().delete(&moving.id).unwrap();
                    std::thread::yield_now();
                    let _store = store.lock().unwrap();
                    fs::rename(t.path().join(format!("{}.deleted", moving.id)), t.path().join(&moving.id)).unwrap();
                }
            });
            let kept = Kept::default();
            while !done.load(Ordering::SeqCst) {
                let least = saved.load(Ordering::SeqCst);
                let listing = list(t.path(), &kept, later(), |id| store.lock().unwrap().row(id)).unwrap();
                assert_eq!(listing.damaged, Vec::<String>::new());
                let row = listing.projects.iter().find(|row| row.id == id).unwrap();
                let shown: usize = row.title.parse().unwrap();
                assert!(shown >= least, "{shown} was shown after {least} was saved");
                assert_eq!(row.word_count, Some(shown as u64 + 2));
            }
        });
    }
}
