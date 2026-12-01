//! Is this project safely stored? Seam only (MY06).
use serde::Serialize;

#[derive(Serialize, Debug, Clone, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Health {
    pub saved_at: String,
    pub revision: i64,
    pub check: String,
    pub safety_copy_at: Option<String>,
    pub readable_copy_current: bool,
}

#[tauri::command]
pub fn project_health(id: String) -> Result<Health, String> {
    let _ = id;
    Err("not built yet".into())
}
