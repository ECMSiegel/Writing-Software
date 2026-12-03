//! Research sources gathered from every project in a folder. Seam only (MY06).
use rusqlite::{Connection, OptionalExtension};
use serde::Serialize;
use serde_json::{json, Value};

#[derive(Serialize, Debug, Clone, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct FolderSources {
    pub project_id: String,
    pub project_title: String,
    pub sources: serde_json::Value,
}

/// A sibling that could not be read, named by title when the title is readable, else by folder id.
#[derive(Serialize, Debug, Clone, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct SkippedProject {
    pub project_id: String,
    pub title: String,
}

#[derive(Serialize, Debug, Clone, PartialEq, Default)]
#[serde(rename_all = "camelCase")]
pub struct FolderSourcesResult {
    pub projects: Vec<FolderSources>,
    pub skipped: Vec<SkippedProject>,
}

/// One requested project after the open step: its folder is gone (set aside or deleted),
/// or a read-only handle or the reason it could not be opened.
enum Opened {
    Gone,
    Db(Result<Connection, String>),
}

#[tauri::command]
pub fn folder_sources(
    ids: Vec<String>,
    state: tauri::State<'_, crate::State>,
) -> Result<FolderSourcesResult, String> {
    // Open read-only connections while the Store is locked, then drop the lock before querying.
    let databases = {
        let store = state.0.lock().map_err(|error| error.to_string())?;
        ids.into_iter()
            .map(|id| {
                let opened = match store.dir(&id) {
                    Ok(dir) if !dir.is_dir() => Opened::Gone,
                    _ => Opened::Db(store.read_only(&id)),
                };
                (id, opened)
            })
            .collect::<Vec<_>>()
    };
    Ok(gather(databases))
}

/// One unreadable project never hides the others: it is skipped and named. Read-only throughout.
fn gather(databases: Vec<(String, Opened)>) -> FolderSourcesResult {
    let mut result = FolderSourcesResult::default();
    for (id, opened) in databases {
        let Opened::Db(opened) = opened else { continue };
        let read = opened.map_err(|_| None).and_then(|db| {
            folder_sources_from(&db, &id).map_err(|_| title_of(&db, &id))
        });
        match read {
            Ok(item) => result.projects.push(item),
            Err(title) => result.skipped.push(SkippedProject {
                title: title.unwrap_or_else(|| id.clone()),
                project_id: id,
            }),
        }
    }
    result
}

fn title_of(db: &Connection, id: &str) -> Option<String> {
    db.query_row(
        "SELECT json_extract(data, '$.title') FROM project WHERE id=?1",
        [id],
        |row| row.get::<_, Option<String>>(0),
    )
    .ok()
    .flatten()
    .filter(|title| !title.trim().is_empty())
}

fn folder_sources_from(db: &Connection, id: &str) -> Result<FolderSources, String> {
    let row: Option<(String, Option<String>)> = db
        .query_row(
            "SELECT json_extract(data, '$.title'), json_extract(data, '$.research.sources') FROM project WHERE id=?1",
            [id],
            |row| Ok((row.get(0)?, row.get(1)?)),
        )
        .optional()
        .map_err(|error| error.to_string())?;
    let Some((project_title, serialized_sources)) = row else {
        return Err("Project is missing from its database.".into());
    };
    let sources = match serialized_sources {
        Some(serialized) => {
            serde_json::from_str::<Value>(&serialized).map_err(|error| error.to_string())?
        }
        None => json!([]),
    };
    if !sources.is_array() {
        return Err("Project research sources are invalid.".into());
    }
    Ok(FolderSources {
        project_id: id.into(),
        project_title,
        sources,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::store::{Project, Store};
    use serde_json::{json, Map};
    use uuid::Uuid;

    fn project(id: String, title: &str, sources: serde_json::Value) -> Project {
        let mut extra = Map::new();
        extra.insert(
            "research".into(),
            json!({
                "sources": sources,
                "notes": [{"id":"private-note","text":"not returned"}],
                "footnotes": [],
                "pdfs": [{"id":"loose-pdf","name":"not returned.pdf","assetId":"asset1","byteLength":3}]
            }),
        );
        Project {
            id,
            title: title.into(),
            created_at: "2026-12-01".into(),
            updated_at: "2026-12-01".into(),
            revision: 1,
            order: vec![],
            entries: vec![],
            extra,
        }
    }

    #[test]
    fn returns_only_research_sources_from_the_requested_project() {
        let temp = tempfile::tempdir().unwrap();
        let mut store = Store::new(temp.path().to_path_buf()).unwrap();
        let id = Uuid::new_v4().to_string();
        let source = json!({"id":"source-1","kind":"book","title":"A shared source"});
        store
            .save(&project(
                id.clone(),
                "Other project",
                json!([source.clone()]),
            ))
            .unwrap();
        let db = store.read_only(&id).unwrap();

        let result = folder_sources_from(&db, &id).unwrap();
        assert_eq!(result.project_id, id);
        assert_eq!(result.project_title, "Other project");
        assert_eq!(result.sources, json!([source]));
    }

    #[test]
    fn a_project_without_sources_returns_an_empty_list() {
        let temp = tempfile::tempdir().unwrap();
        let mut store = Store::new(temp.path().to_path_buf()).unwrap();
        let id = Uuid::new_v4().to_string();
        store
            .save(&project(id.clone(), "No sources", json!([])))
            .unwrap();
        let db = store.read_only(&id).unwrap();

        assert_eq!(folder_sources_from(&db, &id).unwrap().sources, json!([]));
    }

    fn opened(store: &Store, id: &str) -> (String, Opened) {
        let opened = match store.dir(id) {
            Ok(dir) if !dir.is_dir() => Opened::Gone,
            _ => Opened::Db(store.read_only(id)),
        };
        (id.to_string(), opened)
    }

    fn three_siblings() -> (tempfile::TempDir, Store, [String; 3]) {
        let temp = tempfile::tempdir().unwrap();
        let mut store = Store::new(temp.path().to_path_buf()).unwrap();
        let ids = [(); 3].map(|_| Uuid::new_v4().to_string());
        for (n, id) in ids.iter().enumerate() {
            let sources = json!([{"id": format!("s{n}"), "kind":"book", "title": format!("Source {n}")}]);
            store
                .save(&project(id.clone(), &format!("Project {n}"), sources))
                .unwrap();
        }
        (temp, store, ids)
    }

    #[test]
    fn a_corrupt_database_is_skipped_and_named_by_id_while_the_others_are_listed() {
        let (temp, store, ids) = three_siblings();
        let path = temp.path().join(&ids[1]).join("project.sqlite3");
        std::fs::write(&path, b"this is not a sqlite database at all").unwrap();
        let before = std::fs::read(&path).unwrap();

        let result = gather(ids.iter().map(|id| opened(&store, id)).collect());

        let listed: Vec<_> = result.projects.iter().map(|p| p.project_id.clone()).collect();
        assert_eq!(listed, vec![ids[0].clone(), ids[2].clone()]);
        assert_eq!(
            result.skipped,
            vec![SkippedProject { project_id: ids[1].clone(), title: ids[1].clone() }]
        );
        assert_eq!(std::fs::read(&path).unwrap(), before, "read-only: nothing repaired");
    }

    #[test]
    fn a_project_with_invalid_sources_is_skipped_by_its_title() {
        let (_temp, mut store, ids) = three_siblings();
        let mut broken = project(ids[2].clone(), "Broken sources", json!({"not": "a list"}));
        broken.revision = 2;
        store.save(&broken).unwrap();

        let result = gather(ids.iter().map(|id| opened(&store, id)).collect());

        assert_eq!(result.projects.len(), 2);
        assert_eq!(
            result.skipped,
            vec![SkippedProject { project_id: ids[2].clone(), title: "Broken sources".into() }]
        );
    }

    #[test]
    fn a_missing_database_file_is_skipped_by_id() {
        let (temp, store, ids) = three_siblings();
        std::fs::remove_file(temp.path().join(&ids[0]).join("project.sqlite3")).unwrap();

        let result = gather(ids.iter().map(|id| opened(&store, id)).collect());

        assert_eq!(result.projects.len(), 2);
        assert_eq!(result.skipped.len(), 1);
        assert_eq!(result.skipped[0].project_id, ids[0]);
    }

    #[test]
    fn an_empty_folder_lists_nothing_and_skips_nothing() {
        assert_eq!(gather(vec![]), FolderSourcesResult::default());
    }

    #[test]
    fn a_sibling_without_sources_is_listed_with_an_empty_list() {
        let temp = tempfile::tempdir().unwrap();
        let mut store = Store::new(temp.path().to_path_buf()).unwrap();
        let id = Uuid::new_v4().to_string();
        store.save(&project(id.clone(), "Bare", json!([]))).unwrap();

        let result = gather(vec![opened(&store, &id)]);

        assert_eq!(result.projects.len(), 1);
        assert_eq!(result.projects[0].sources, json!([]));
        assert!(result.skipped.is_empty());
    }

    #[test]
    fn a_set_aside_deleted_project_is_neither_listed_nor_reported() {
        let (temp, mut store, ids) = three_siblings();
        store.delete(&ids[0]).unwrap();
        assert!(temp.path().join(format!("{}.deleted", ids[0])).is_dir());

        let result = gather(ids.iter().map(|id| opened(&store, id)).collect());

        assert_eq!(result.projects.len(), 2);
        assert!(result.skipped.is_empty());
        assert!(result.projects.iter().all(|p| p.project_id != ids[0]));
    }
}
