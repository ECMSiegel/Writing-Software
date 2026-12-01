//! A quick look inside a project without opening it. Seam only (MY06).
use serde::Serialize;

#[derive(Serialize, Debug, Clone, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct PeekSection {
    pub title: String,
    pub words: u64,
}

#[derive(Serialize, Debug, Clone, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Peek {
    pub title: String,
    pub sections: Vec<PeekSection>,
    pub opening: String,
}

#[tauri::command]
pub fn peek_project(id: String) -> Result<Peek, String> {
    let _ = id;
    Err("not built yet".into())
}
