//! Two small things about how the app shows itself (MY54b).
//!
//! 1. The recent projects on the Dock icon's menu. The page sends the same list File > Open Recent
//!    shows (`set_dock_recent`); Rust only remembers it. When macOS asks for the Dock menu it calls
//!    `applicationDockMenu:` on the app delegate, which builds a fresh NSMenu from the remembered
//!    list on the main thread (nothing Objective-C is stored between calls). A click sends the
//!    same `folio:menu` event, with the same `recent:<id>` id, that the File menu row sends, so the
//!    page opens it through the same code (and re-checks it against the saved list first).
//!    tao's app delegate has no such method, so, like quit.rs, it is added to tao's delegate class
//!    at run time with `class_addMethod`. Any failure leaves the Dock without a recent list.
//! 2. The window starts hidden (tauri.conf.json `visible: false`) so it never jumps when the saved
//!    size and place are applied; the page shows it after placing it. `install` also starts a
//!    fallback that shows the window after `SHOW_AFTER_MS` whatever the page does, so a page that
//!    never loads cannot leave the app with no window.
//!
//! Not verified in a native app: see notes/MY54b.md.

use serde::Deserialize;
use std::sync::Mutex;

/// The window is shown by the fallback no later than this after launch.
pub const SHOW_AFTER_MS: u64 = 1_500;
/// If `show` still fails this long after launch, the watcher gives up.
pub const GIVE_UP_AFTER_MS: u64 = 30_000;
const MAX_ITEMS: usize = 8;
const MAX_TITLE_CHARS: usize = 80;
const MAX_ID_CHARS: usize = 100;

#[derive(Clone, Debug, Deserialize, PartialEq, Eq)]
pub struct DockItem {
    pub id: String,
    pub title: String,
}

static LIST: Mutex<Vec<DockItem>> = Mutex::new(Vec::new());

/// What the Dock menu may show: at most eight rows, none without an id or a title, titles cut short.
pub fn clean_items(items: Vec<DockItem>) -> Vec<DockItem> {
    items
        .into_iter()
        .filter(|i| !i.id.trim().is_empty() && !i.title.trim().is_empty() && i.id.chars().count() <= MAX_ID_CHARS)
        .take(MAX_ITEMS)
        .map(|i| DockItem { id: i.id, title: i.title.chars().take(MAX_TITLE_CHARS).collect() })
        .collect()
}

/// The page event for a Dock click: the same id File > Open Recent sends. A project that is not in
/// the list the page last sent is ignored.
pub fn click_event(list: &[DockItem], id: &str) -> Option<String> {
    list.iter().find(|i| i.id == id).map(|i| format!("recent:{}", i.id))
}

#[derive(Debug, PartialEq, Eq)]
pub enum Fallback {
    /// The window is already visible: the watcher ends.
    Stop,
    Wait,
    /// Still hidden and `show` keeps failing: stop trying.
    GiveUp,
    /// Still hidden after the delay: show it now.
    Show,
}

pub fn fallback(visible: bool, waited_ms: u64) -> Fallback {
    if visible {
        Fallback::Stop
    } else if waited_ms >= GIVE_UP_AFTER_MS {
        Fallback::GiveUp
    } else if waited_ms >= SHOW_AFTER_MS {
        Fallback::Show
    } else {
        Fallback::Wait
    }
}

#[tauri::command]
pub fn set_dock_recent(items: Vec<DockItem>) -> Result<(), String> {
    let clean = clean_items(items);
    *LIST.lock().map_err(|_| "the Dock list is unavailable".to_string())? = clean;
    Ok(())
}

/// Call once after `Builder::build`, before `run`, on the main thread.
pub fn install(app: &tauri::App) {
    start_show_fallback(app.handle().clone());
    #[cfg(target_os = "macos")]
    macos::install(app.handle().clone());
}

fn start_show_fallback(app: tauri::AppHandle) {
    use tauri::Manager;
    std::thread::spawn(move || {
        let step = 100;
        let mut waited = 0;
        loop {
            // No main window (or it cannot be asked): count as hidden; there is nothing to show then.
            let window = app.get_webview_window("main");
            let visible = window.as_ref().and_then(|w| w.is_visible().ok()).unwrap_or(false);
            match fallback(visible, waited) {
                Fallback::Stop | Fallback::GiveUp => return,
                // Show: still hidden. Stop only after a real show; a window that does not exist yet
                // (created after install) is tried again, so the app never stays windowless.
                Fallback::Show => {
                    if let Some(w) = window {
                        if w.show().is_ok() {
                            return;
                        }
                    }
                }
                Fallback::Wait => {}
            }
            std::thread::sleep(std::time::Duration::from_millis(step));
            waited += step;
        }
    });
}

#[cfg(target_os = "macos")]
mod macos {
    use super::*;
    use objc2::ffi::class_addMethod;
    use objc2::rc::Retained;
    use objc2::runtime::{AnyClass, AnyObject, Imp, Sel};
    use objc2::{msg_send, sel, MainThreadMarker};
    use objc2_app_kit::{NSApplication, NSMenu, NSMenuItem};
    use objc2_foundation::NSString;
    use std::sync::OnceLock;
    use tauri::{Emitter, Manager};

    static HANDLE: OnceLock<tauri::AppHandle> = OnceLock::new();

    /// `- (NSMenu *)applicationDockMenu:(NSApplication *)sender`. AppKit calls it on the main thread
    /// each time the Dock menu opens. Returns nil (no extra rows) on any problem.
    extern "C" fn dock_menu(this: *mut AnyObject, _sel: Sel, _sender: *mut AnyObject) -> *mut AnyObject {
        std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| build_menu(this))).unwrap_or(std::ptr::null_mut())
    }

    fn build_menu(delegate: *mut AnyObject) -> *mut AnyObject {
        // Sound: AppKit calls this on the main thread; if not, we refuse rather than touch AppKit.
        let Some(mtm) = MainThreadMarker::new() else { return std::ptr::null_mut() };
        let items = match LIST.lock() {
            Ok(list) => list.clone(),
            Err(_) => return std::ptr::null_mut(),
        };
        if items.is_empty() {
            return std::ptr::null_mut();
        }
        let menu = NSMenu::new(mtm);
        for item in &items {
            let title = NSString::from_str(&item.title);
            let no_key = NSString::from_str("");
            // Sound: the action selector is the one added to this same delegate class in `install`,
            // taking the clicked item as its only argument.
            let row = unsafe {
                NSMenuItem::initWithTitle_action_keyEquivalent(
                    mtm.alloc(),
                    &title,
                    Some(sel!(dockRecentClicked:)),
                    &no_key,
                )
            };
            let id = NSString::from_str(&item.id);
            // Sound: `delegate` is the live app delegate (kept for the whole run, and NSMenuItem
            // only holds its target weakly); the represented object is retained by the item.
            unsafe {
                row.setTarget(delegate.as_ref());
                row.setRepresentedObject(Some(&id));
            }
            menu.addItem(&row);
        }
        // Sound: hand AppKit an autoreleased menu, as a Cocoa getter does; it keeps it as it needs.
        Retained::autorelease_return(menu) as *mut AnyObject
    }

    /// `- (void)dockRecentClicked:(NSMenuItem *)sender`: tell the page which project was picked.
    extern "C" fn recent_clicked(_this: *mut AnyObject, _sel: Sel, sender: *mut AnyObject) {
        let _ = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
            let (Some(app), Some(item)) = (HANDLE.get(), unsafe { (sender as *const NSMenuItem).as_ref() }) else {
                return;
            };
            let Some(object) = item.representedObject() else { return };
            let Ok(id) = object.downcast::<NSString>() else { return };
            let list = match LIST.lock() {
                Ok(list) => list.clone(),
                Err(_) => return,
            };
            if let Some(event) = click_event(&list, &id.to_string()) {
                let _ = app.emit("folio:menu", event);
                // The Dock menu is mostly used while the window is minimised or behind other apps.
                if let Some(window) = app.get_webview_window("main") {
                    let _ = window.unminimize();
                    let _ = window.show();
                    let _ = window.set_focus();
                }
            }
        }));
    }

    pub fn install(app: tauri::AppHandle) {
        let Some(mtm) = MainThreadMarker::new() else { return };
        let ns_app = NSApplication::sharedApplication(mtm);
        // Sound: plain getter on the shared application, on the main thread.
        let delegate: *mut AnyObject = unsafe { msg_send![&*ns_app, delegate] };
        if delegate.is_null() {
            return;
        }
        // Sound: the delegate is non-null and lives for the whole run.
        let class: &'static AnyClass = unsafe { (*delegate).class() };
        let menu_sel = sel!(applicationDockMenu:);
        let click_sel = sel!(dockRecentClicked:);
        // Only tao's delegate, and never replace a method that already exists.
        if class.name().to_bytes() != b"TaoAppDelegateParent"
            || class.instance_method(menu_sel).is_some()
            || class.instance_method(click_sel).is_some()
        {
            return;
        }
        let _ = HANDLE.set(app);
        // Sound: both functions have exactly the C signatures the encodings below describe.
        let menu_imp: Imp = unsafe {
            std::mem::transmute::<extern "C" fn(*mut AnyObject, Sel, *mut AnyObject) -> *mut AnyObject, Imp>(dock_menu)
        };
        let click_imp: Imp = unsafe {
            std::mem::transmute::<extern "C" fn(*mut AnyObject, Sel, *mut AnyObject), Imp>(recent_clicked)
        };
        let class_ptr = class as *const AnyClass as *mut AnyClass;
        // Sound: the click method goes in first, so a Dock menu is never offered without it.
        let added = unsafe {
            class_addMethod(class_ptr, click_sel, click_imp, c"v@:@".as_ptr()).as_bool()
                && class_addMethod(class_ptr, menu_sel, menu_imp, c"@@:@".as_ptr()).as_bool()
        };
        if added {
            // AppKit may remember which delegate methods exist: hand it the same delegate again.
            let _: () = unsafe { msg_send![&*ns_app, setDelegate: delegate] };
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn item(id: &str, title: &str) -> DockItem {
        DockItem { id: id.into(), title: title.into() }
    }

    #[test]
    fn the_dock_list_keeps_eight_rows_and_drops_empty_ones() {
        let many: Vec<DockItem> = (0..12).map(|n| item(&format!("id{n}"), &format!("P{n}"))).collect();
        assert_eq!(clean_items(many).len(), 8);
        let kept = clean_items(vec![item("", "No id"), item("a", "  "), item("b", "Fine")]);
        assert_eq!(kept, vec![item("b", "Fine")]);
    }

    #[test]
    fn long_titles_are_cut_and_oversized_ids_refused() {
        let long = "x".repeat(300);
        assert_eq!(clean_items(vec![item("a", &long)])[0].title.chars().count(), MAX_TITLE_CHARS);
        assert!(clean_items(vec![item(&"i".repeat(101), "T")]).is_empty());
    }

    #[test]
    fn an_ampersand_is_kept_as_it_is() {
        // The Dock menu is built straight on AppKit: no menu library eats a single "&".
        assert_eq!(clean_items(vec![item("a", "Tom & Jerry")])[0].title, "Tom & Jerry");
    }

    #[test]
    fn a_click_sends_the_same_event_as_the_file_menu_row() {
        let list = vec![item("abc", "A")];
        assert_eq!(click_event(&list, "abc"), Some("recent:abc".to_string()));
        assert_eq!(click_event(&list, "other"), None);
    }

    #[test]
    fn the_window_is_shown_by_the_fallback_only_when_it_is_still_hidden_after_the_delay() {
        assert_eq!(fallback(true, 0), Fallback::Stop);
        assert_eq!(fallback(true, SHOW_AFTER_MS * 3), Fallback::Stop);
        assert_eq!(fallback(false, 0), Fallback::Wait);
        assert_eq!(fallback(false, SHOW_AFTER_MS - 1), Fallback::Wait);
        assert_eq!(fallback(false, SHOW_AFTER_MS), Fallback::Show);
    }

    #[test]
    fn the_fallback_gives_up_when_show_keeps_failing() {
        assert_eq!(fallback(false, GIVE_UP_AFTER_MS - 1), Fallback::Show);
        assert_eq!(fallback(false, GIVE_UP_AFTER_MS), Fallback::GiveUp);
        assert_eq!(fallback(true, GIVE_UP_AFTER_MS), Fallback::Stop);
    }
}
