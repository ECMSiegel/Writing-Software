//! The Mac menu bar, built from a model the app sends. Seam only (MY06). The built version
//! emits the event `folio:menu` with the clicked item's id.
use serde::Deserialize;

#[derive(Deserialize, Debug, Clone, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct MenuItem {
    pub id: String,
    pub label: String,
    pub accelerator: Option<String>,
    pub enabled: bool,
    pub checked: Option<bool>,
    pub separator: Option<bool>,
    pub children: Option<Vec<MenuItem>>,
}

#[derive(Deserialize, Debug, Clone, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct MenuGroup {
    pub title: String,
    pub items: Vec<MenuItem>,
}

pub type MenuModel = Vec<MenuGroup>;

#[tauri::command]
pub fn set_app_menu(model: MenuModel) -> Result<(), String> {
    let _ = model;
    Err("not built yet".into())
}
