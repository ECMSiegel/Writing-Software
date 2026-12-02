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

#[tauri::command]
pub fn folder_sources(
    ids: Vec<String>,
    state: tauri::State<'_, crate::State>,
) -> Result<Vec<FolderSources>, String> {
    // Open read-only connections while the Store is locked, then drop the lock before querying.
    let databases = {
        let store = state.0.lock().map_err(|error| error.to_string())?;
        ids.into_iter()
            .map(|id| store.read_only(&id).map(|db| (id, db)))
            .collect::<Result<Vec<_>, _>>()?
    };
    databases
        .iter()
        .map(|(id, db)| folder_sources_from(db, id))
        .collect()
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
}
