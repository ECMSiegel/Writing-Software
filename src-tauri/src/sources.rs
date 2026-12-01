//! Research sources gathered from every project in a folder. Seam only (MY06).
use serde::Serialize;

#[derive(Serialize, Debug, Clone, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct FolderSources {
    pub project_id: String,
    pub project_title: String,
    pub sources: serde_json::Value,
}

#[tauri::command]
pub fn folder_sources(ids: Vec<String>) -> Result<Vec<FolderSources>, String> {
    let _ = ids;
    Err("not built yet".into())
}
