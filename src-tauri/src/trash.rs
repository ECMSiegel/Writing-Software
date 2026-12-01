//! Set-aside projects: list, restore, hand to the Mac's Trash, and the age sweep.
//! Seam only (MY06): each command answers "not built yet" until its task fills it in.
use serde::Serialize;

#[derive(Serialize, Debug, Clone, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct TrashItem {
    pub id: String,
    pub title: String,
    pub deleted_at: String,
    pub word_count: u64,
}

#[tauri::command]
pub fn list_trash() -> Result<Vec<TrashItem>, String> {
    Err("not built yet".into())
}
#[tauri::command]
pub fn restore_project(id: String) -> Result<(), String> {
    let _ = id;
    Err("not built yet".into())
}
#[tauri::command]
pub fn trash_now(id: String) -> Result<(), String> {
    let _ = id;
    Err("not built yet".into())
}
#[tauri::command]
pub fn sweep_trash(days: u32) -> Result<u32, String> {
    let _ = days;
    Err("not built yet".into())
}
