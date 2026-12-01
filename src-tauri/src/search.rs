//! Search across every project's sections. Seam only (MY06).
use serde::Serialize;

#[derive(Serialize, Debug, Clone, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Hit {
    pub project_id: String,
    pub project_title: String,
    pub entry_id: String,
    pub entry_title: String,
    pub snippet: String,
    pub offset: u64,
}

#[tauri::command]
pub fn search_projects(query: String, limit: u32) -> Result<Vec<Hit>, String> {
    let _ = (query, limit);
    Err("not built yet".into())
}
