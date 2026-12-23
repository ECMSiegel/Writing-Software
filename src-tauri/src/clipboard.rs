//! Cut, copy and both pastes from the app's own menus (K7). Sends the Mac's own command to whatever has the
//! focus, the way the Edit menu does, so the page gets a real cut, copy or paste event.

/// The AppKit command for each name the page may send. Nothing else reaches AppKit.
fn selector_for(name: &str) -> Option<&'static str> {
    match name {
        "cut" => Some("cut:"),
        "copy" => Some("copy:"),
        "paste" => Some("paste:"),
        "pasteAsPlainText" => Some("pasteAsPlainText:"),
        _ => None,
    }
}

#[cfg(target_os = "macos")]
mod macos {
    use objc2::{runtime::Sel, MainThreadMarker};
    use objc2_app_kit::NSApplication;
    use std::ffi::CString;

    /// True when something in the focused window took the command.
    fn send(app: &NSApplication, selector: &str) -> Result<bool, String> {
        let name = CString::new(selector).map_err(|e| e.to_string())?;
        let action = Sel::register(&name);
        // SAFETY: a standard AppKit editing command; no target and no sender, as from the Edit menu.
        Ok(unsafe { app.sendAction_to_from(action, None, None) })
    }

    pub fn send_on_main(selector: &str) -> Result<(), String> {
        let mtm = MainThreadMarker::new()
            .ok_or_else(|| "The clipboard must be used on the macOS main thread".to_string())?;
        let app = NSApplication::sharedApplication(mtm);
        // Where nothing answers the plain command, an ordinary paste is sent: the page already knows it is plain.
        if send(&app, selector)? || (selector == "pasteAsPlainText:" && send(&app, "paste:")?) {
            return Ok(());
        }
        Err("The Mac did not accept this from the menu.".into())
    }
}

#[tauri::command]
pub async fn clipboard_action(app: tauri::AppHandle, name: String) -> Result<(), String> {
    let selector = selector_for(&name).ok_or("Unknown clipboard action")?;
    #[cfg(target_os = "macos")]
    {
        let (tx, rx) = std::sync::mpsc::sync_channel(1);
        app.run_on_main_thread(move || {
            let _ = tx.send(macos::send_on_main(selector));
        })
        .map_err(|e| format!("Could not reach the macOS main thread: {e}"))?;
        return rx
            .recv()
            .map_err(|e| format!("The clipboard action ended without a result: {e}"))?;
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = (app, selector);
        Err("Not available here".into())
    }
}

// Only the names are tested here: sending a command would use the real clipboard.
#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn each_name_has_exactly_its_own_selector() {
        assert_eq!(selector_for("cut"), Some("cut:"));
        assert_eq!(selector_for("copy"), Some("copy:"));
        assert_eq!(selector_for("paste"), Some("paste:"));
        assert_eq!(selector_for("pasteAsPlainText"), Some("pasteAsPlainText:"));
    }

    #[test]
    fn any_other_name_is_refused() {
        for name in [
            "",
            "Paste",
            "paste:",
            "pastePlain",
            "delete",
            "terminate:",
            "cut\0",
        ] {
            assert_eq!(selector_for(name), None, "{name:?}");
        }
    }
}
