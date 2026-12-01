//! Copies of a project into a folder the owner chose.
//! Seam only (MY06). The built version must call `crate::shell::allow_backup_folder` with the
//! chosen folder so `reveal_path` may open it.
use serde::Serialize;

#[derive(Serialize, Debug, Clone, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct BackupItem {
    pub path: String,
    pub made_at: String,
}

#[tauri::command]
pub fn backup_now(id: String, folder: String) -> Result<String, String> {
    let _ = (id, folder);
    Err("not built yet".into())
}
#[tauri::command]
pub fn list_backups(id: String, folder: String) -> Result<Vec<BackupItem>, String> {
    let _ = (id, folder);
    Err("not built yet".into())
}
