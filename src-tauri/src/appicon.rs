//! The Dock icon (MY38). The page draws a tinted PNG and sends it here; the running
//! application's icon image is replaced for as long as the app is open.

const MAX_PNG_BYTES: usize = 4 * 1024 * 1024;
const PNG_SIGNATURE: [u8; 8] = [0x89, b'P', b'N', b'G', 0x0D, 0x0A, 0x1A, 0x0A];

/// Refuses anything that is not a PNG of a sane size before it reaches AppKit.
fn check_png(png: &[u8]) -> Result<(), String> {
    if png.len() > MAX_PNG_BYTES {
        return Err("The Dock icon image is too large".into());
    }
    if !png.starts_with(&PNG_SIGNATURE) {
        return Err("The Dock icon image is not a PNG".into());
    }
    Ok(())
}

#[cfg(target_os = "macos")]
mod macos {
    use objc2::{AnyThread, MainThreadMarker};
    use objc2_app_kit::{NSApplication, NSImage};
    use objc2_foundation::NSData;

    pub fn set_on_main(png: &[u8]) -> Result<(), String> {
        let mtm = MainThreadMarker::new()
            .ok_or_else(|| "The Dock icon must be set on the macOS main thread".to_string())?;
        let data = NSData::with_bytes(png);
        let image = NSImage::initWithData(NSImage::alloc(), &data)
            .ok_or_else(|| "macOS could not read the Dock icon image".to_string())?;
        let app = NSApplication::sharedApplication(mtm);
        unsafe { app.setApplicationIconImage(Some(&image)) };
        Ok(())
    }
}

#[tauri::command]
pub async fn set_dock_icon(app: tauri::AppHandle, png: Vec<u8>) -> Result<(), String> {
    check_png(&png)?;
    #[cfg(target_os = "macos")]
    {
        let (tx, rx) = std::sync::mpsc::sync_channel(1);
        app.run_on_main_thread(move || {
            let _ = tx.send(macos::set_on_main(&png));
        })
        .map_err(|e| format!("Could not reach the macOS main thread: {e}"))?;
        return rx
            .recv()
            .map_err(|e| format!("The Dock icon change ended without a result: {e}"))?;
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = app;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn accepts_a_png_header() {
        let mut bytes = PNG_SIGNATURE.to_vec();
        bytes.extend_from_slice(b"rest");
        assert!(check_png(&bytes).is_ok());
    }

    #[test]
    fn refuses_other_bytes_and_empty_input() {
        assert!(check_png(b"GIF89a....").is_err());
        assert!(check_png(&[]).is_err());
    }

    #[test]
    fn refuses_an_oversized_image() {
        let mut bytes = PNG_SIGNATURE.to_vec();
        bytes.resize(MAX_PNG_BYTES + 1, 0);
        assert!(check_png(&bytes).is_err());
    }
}
