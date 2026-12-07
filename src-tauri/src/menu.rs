//! The Mac menu bar, built from a model the app sends. Seam only (MY06). The built version
//! emits the event `folio:menu` with the clicked item's id.
use serde::Deserialize;
use tauri::{menu::*, AppHandle, Emitter, Manager};
use std::collections::HashSet;
use std::sync::Mutex;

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

/// The system items AppKit words and keys itself; the model only says where they go.
#[derive(Debug, Clone, Copy, PartialEq)]
enum Role {
    About,
    Services,
    Hide,
    HideOthers,
    ShowAll,
    Minimize,
    Zoom,
    CloseWindow,
    Fullscreen,
    Undo,
    Redo,
    Cut,
    Copy,
    Paste,
    SelectAll,
}

/// What one model item becomes. Quit is deliberately an ordinary item (see `QUIT_ID`).
#[derive(Debug, Clone, PartialEq)]
enum Plan {
    Separator,
    Role(Role),
    /// A submenu (File > Open Recent): its rows are planned the same way.
    Submenu { id: String, label: String, enabled: bool },
    Check { id: String, label: String, enabled: bool, checked: bool, accelerator: Option<String> },
    Plain { id: String, label: String, enabled: bool, accelerator: Option<String> },
}

/// Quit must not be AppKit's `terminate:` (PredefinedMenuItem::quit): that ends the process
/// without `RunEvent::ExitRequested`, so the page never flushes unsaved writing. As an ordinary
/// item it reaches `app.exit(0)` in the menu handler, which raises ExitRequested (lib.rs).
const QUIT_ID: &str = "quit";

fn role_for(id: &str) -> Option<Role> {
    Some(match id {
        "about" => Role::About,
        "system.services" => Role::Services,
        "system.hide" => Role::Hide,
        "system.hideOthers" => Role::HideOthers,
        "system.showAll" => Role::ShowAll,
        "system.minimize" => Role::Minimize,
        "system.zoom" => Role::Zoom,
        "system.closeWindow" => Role::CloseWindow,
        "system.fullscreen" => Role::Fullscreen,
        "system.undo" => Role::Undo,
        "system.redo" => Role::Redo,
        "system.cut" => Role::Cut,
        "system.copy" => Role::Copy,
        "system.paste" => Role::Paste,
        "system.selectAll" => Role::SelectAll,
        _ => return None,
    })
}

fn plan_item(item: &MenuItem) -> Plan {
    if item.separator.unwrap_or(false) {
        return Plan::Separator;
    }
    if let Some(role) = role_for(&item.id) {
        return Plan::Role(role);
    }
    if item.children.is_some() {
        return Plan::Submenu { id: item.id.clone(), label: item.label.clone(), enabled: item.enabled };
    }
    match item.checked {
        Some(checked) => Plan::Check {
            id: item.id.clone(),
            label: item.label.clone(),
            enabled: item.enabled,
            checked,
            accelerator: item.accelerator.clone(),
        },
        None => Plan::Plain {
            id: item.id.clone(),
            label: item.label.clone(),
            enabled: item.enabled,
            accelerator: item.accelerator.clone(),
        },
    }
}

/// Ids whose clicks go to the page as `folio:menu` (not system items, and not Quit).
fn action_ids(model: &MenuModel) -> HashSet<String> {
    fn collect(items: &[MenuItem], ids: &mut HashSet<String>) {
        for item in items {
            if item.separator.unwrap_or(false) {
                continue;
            }
            if let Some(children) = &item.children {
                collect(children, ids);
            } else if role_for(&item.id).is_none() && item.id != QUIT_ID {
                ids.insert(item.id.clone());
            }
        }
    }
    let mut ids = HashSet::new();
    for group in model {
        collect(&group.items, &mut ids);
    }
    ids
}

/// Adds the planned rows (and, recursively, a submenu's rows) to a submenu builder.
fn add_items<'a>(
    app: &AppHandle,
    mut submenu: SubmenuBuilder<'a, tauri::Wry, AppHandle>,
    items: &[MenuItem],
) -> Result<SubmenuBuilder<'a, tauri::Wry, AppHandle>, String> {
    for item in items {
        match plan_item(item) {
            Plan::Separator => submenu = submenu.separator(),
            Plan::Role(role) => {
                let value = role_item(app, role).map_err(|error| error.to_string())?;
                submenu = submenu.item(&value);
            }
            Plan::Submenu { id, label, enabled } => {
                let inner = SubmenuBuilder::with_id(app, &id, &label).enabled(enabled);
                let inner = add_items(app, inner, item.children.as_deref().unwrap_or(&[]))?
                    .build()
                    .map_err(|error| error.to_string())?;
                submenu = submenu.item(&inner);
            }
            Plan::Check { id, label, enabled, checked, accelerator } => {
                let mut builder = CheckMenuItemBuilder::with_id(&id, &label).enabled(enabled).checked(checked);
                if let Some(key) = accelerator {
                    builder = builder.accelerator(key);
                }
                let value = builder.build(app).map_err(|error| error.to_string())?;
                submenu = submenu.item(&value);
            }
            Plan::Plain { id, label, enabled, accelerator } => {
                let mut builder = MenuItemBuilder::with_id(&id, &label).enabled(enabled);
                if let Some(key) = accelerator {
                    builder = builder.accelerator(key);
                }
                let value = builder.build(app).map_err(|error| error.to_string())?;
                submenu = submenu.item(&value);
            }
        }
    }
    Ok(submenu)
}

fn role_item(app: &AppHandle, role: Role) -> tauri::Result<PredefinedMenuItem<tauri::Wry>> {
    match role {
        Role::About => PredefinedMenuItem::about(app, None, None),
        Role::Services => PredefinedMenuItem::services(app, None),
        Role::Hide => PredefinedMenuItem::hide(app, None),
        Role::HideOthers => PredefinedMenuItem::hide_others(app, None),
        Role::ShowAll => PredefinedMenuItem::show_all(app, None),
        Role::Minimize => PredefinedMenuItem::minimize(app, None),
        Role::Zoom => PredefinedMenuItem::maximize(app, None),
        Role::CloseWindow => PredefinedMenuItem::close_window(app, None),
        Role::Fullscreen => PredefinedMenuItem::fullscreen(app, None),
        Role::Undo => PredefinedMenuItem::undo(app, None),
        Role::Redo => PredefinedMenuItem::redo(app, None),
        Role::Cut => PredefinedMenuItem::cut(app, None),
        Role::Copy => PredefinedMenuItem::copy(app, None),
        Role::Paste => PredefinedMenuItem::paste(app, None),
        Role::SelectAll => PredefinedMenuItem::select_all(app, None),
    }
}

#[tauri::command]
pub fn set_app_menu(app: AppHandle, model: MenuModel) -> Result<(), String> {
    let action_ids = action_ids(&model);
    let menu = Menu::new(&app).map_err(|error| error.to_string())?;
    for group in model {
        let is_help = group.title == "Help";
        let is_window = group.title == "Window";
        let submenu = add_items(&app, SubmenuBuilder::new(&app, group.title), &group.items)?;
        let submenu = submenu.build().map_err(|error| error.to_string())?;
        if is_help {
            submenu.set_as_help_menu_for_nsapp().map_err(|error| error.to_string())?;
        }
        if is_window {
            submenu.set_as_windows_menu_for_nsapp().map_err(|error| error.to_string())?;
        }
        menu.append(&submenu).map_err(|error| error.to_string())?;
    }
    if app.try_state::<MenuActionIds>().is_none() {
        app.manage(MenuActionIds(Mutex::new(HashSet::new())));
    }
    if app.try_state::<MenuEventsRegistered>().is_none() {
        app.manage(MenuEventsRegistered);
        app.on_menu_event(|app, event| {
            let id = event.id().as_ref();
            if id == QUIT_ID {
                // Not terminate: this raises RunEvent::ExitRequested, which asks the page to save.
                app.exit(0);
            } else if app.state::<MenuActionIds>().0.lock().unwrap().contains(id) {
                let _ = app.emit("folio:menu", id.to_string());
            }
        });
    }
    *app.state::<MenuActionIds>().0.lock().map_err(|_| "menu action registry is unavailable")? = action_ids;
    app.set_menu(menu).map_err(|error| error.to_string())?;
    Ok(())
}

struct MenuEventsRegistered;
struct MenuActionIds(Mutex<HashSet<String>>);

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn menu_model_deserializes_items_accelerators_roles_and_separators() {
        let model: MenuModel = serde_json::from_str(r#"[
          {"title":"Edit","items":[
            {"id":"system.undo","label":"Undo","accelerator":"Cmd+Z","enabled":true},
            {"id":"separator.edit","label":"","enabled":true,"separator":true},
            {"id":"bold","label":"Bold","accelerator":"Cmd+B","enabled":false,"checked":true}
          ]}
        ]"#).unwrap();
        assert_eq!(model.iter().map(|group| group.items.len()).sum::<usize>(), 3);
        assert_eq!(model[0].items[0].accelerator.as_deref(), Some("Cmd+Z"));
        assert_eq!(model[0].items[1].separator, Some(true));
        assert_eq!(model[0].items[2].checked, Some(true));
        assert!(!model[0].items[2].enabled);
    }

    fn sample() -> MenuModel {
        serde_json::from_str(r#"[
          {"title":"Writing Software","items":[
            {"id":"about","label":"About","enabled":true},
            {"id":"openSettings","label":"Settings...","accelerator":"Cmd+,","enabled":true},
            {"id":"system.services","label":"Services","enabled":true},
            {"id":"system.hide","label":"Hide","enabled":true},
            {"id":"system.hideOthers","label":"Hide Others","enabled":true},
            {"id":"system.showAll","label":"Show All","enabled":true},
            {"id":"quit","label":"Quit Writing Software","accelerator":"Cmd+Q","enabled":true}
          ]},
          {"title":"Edit","items":[
            {"id":"system.undo","label":"Undo","accelerator":"Cmd+Z","enabled":true},
            {"id":"sep","label":"","enabled":true,"separator":true},
            {"id":"bold","label":"Bold","accelerator":"Cmd+B","enabled":false,"checked":true},
            {"id":"find","label":"Find","enabled":true}
          ]},
          {"title":"Window","items":[
            {"id":"system.minimize","label":"Minimize","enabled":true},
            {"id":"system.zoom","label":"Zoom","enabled":true},
            {"id":"system.closeWindow","label":"Close Window","enabled":true},
            {"id":"system.fullscreen","label":"Enter Full Screen","enabled":true}
          ]}
        ]"#).unwrap()
    }

    #[test]
    fn model_converts_item_by_item_with_roles_and_accelerators() {
        let plans: Vec<Vec<Plan>> = sample().iter()
            .map(|group| group.items.iter().map(plan_item).collect())
            .collect();
        assert_eq!(plans.iter().map(|group| group.len()).sum::<usize>(), 15);
        assert_eq!(plans[0][0], Plan::Role(Role::About));
        assert_eq!(plans[0][2], Plan::Role(Role::Services));
        assert_eq!(plans[0][3], Plan::Role(Role::Hide));
        assert_eq!(plans[1][0], Plan::Role(Role::Undo));
        assert_eq!(plans[1][1], Plan::Separator);
        assert_eq!(plans[0][4], Plan::Role(Role::HideOthers));
        assert_eq!(plans[0][5], Plan::Role(Role::ShowAll));
        assert_eq!(plans[2], vec![
            Plan::Role(Role::Minimize), Plan::Role(Role::Zoom),
            Plan::Role(Role::CloseWindow), Plan::Role(Role::Fullscreen),
        ]);
        assert_eq!(plans[1][2], Plan::Check {
            id: "bold".into(), label: "Bold".into(), enabled: false, checked: true,
            accelerator: Some("Cmd+B".into()),
        });
        assert_eq!(plans[1][3], Plan::Plain {
            id: "find".into(), label: "Find".into(), enabled: true, accelerator: None,
        });
    }

    #[test]
    fn open_recent_is_a_submenu_whose_rows_reach_the_page() {
        let model: MenuModel = serde_json::from_str(r#"[
          {"title":"File","items":[
            {"id":"recent","label":"Open Recent","enabled":true,"children":[
              {"id":"recent:abc","label":"Alpha","enabled":true},
              {"id":"recent.separator","label":"","enabled":true,"separator":true},
              {"id":"recent.clear","label":"Clear Menu","enabled":false}
            ]},
            {"id":"save","label":"Save","accelerator":"Cmd+S","enabled":true}
          ]}
        ]"#).unwrap();
        assert_eq!(
            plan_item(&model[0].items[0]),
            Plan::Submenu { id: "recent".into(), label: "Open Recent".into(), enabled: true }
        );
        let ids = action_ids(&model);
        assert!(ids.contains("recent:abc") && ids.contains("recent.clear") && ids.contains("save"));
        assert!(!ids.contains("recent") && !ids.contains("recent.separator"));
        let children = model[0].items[0].children.as_ref().unwrap();
        assert_eq!(plan_item(&children[1]), Plan::Separator);
        assert_eq!(plan_item(&children[2]), Plan::Plain {
            id: "recent.clear".into(), label: "Clear Menu".into(), enabled: false, accelerator: None,
        });
    }

    #[test]
    fn quit_is_an_ordinary_item_so_the_page_can_save_before_exit() {
        let quit = sample()[0].items[6].clone();
        assert_eq!(plan_item(&quit), Plan::Plain {
            id: "quit".into(), label: "Quit Writing Software".into(), enabled: true,
            accelerator: Some("Cmd+Q".into()),
        });
        assert!(!action_ids(&sample()).contains("quit"));
    }

    #[test]
    fn only_page_actions_are_sent_to_the_page() {
        let ids = action_ids(&sample());
        let mut sorted: Vec<_> = ids.into_iter().collect();
        sorted.sort();
        assert_eq!(sorted, vec!["bold", "find", "openSettings"]);
    }
}
