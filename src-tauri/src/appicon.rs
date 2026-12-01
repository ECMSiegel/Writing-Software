//! The Dock icon. Seam only (MY06).
#[tauri::command]
pub fn set_dock_icon(png: Vec<u8>) -> Result<(), String> {
    let _ = png;
    Err("not built yet".into())
}
