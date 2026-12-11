//! RP-20: File > Print through the Mac's own Print panel.
//!
//! `print_pdf` takes the PDF bytes the exporter made, hands them to PDFKit (which is what Preview
//! uses) and runs its print operation, so the panel shows the real pages. If PDFKit cannot be
//! reached, the PDF is opened in Preview instead (then in the default app), which is what Print
//! did before 0.6.0. It is self-contained: it does not use `printing.rs`, which is probe code.

use crate::shell::preview_name;

/// The most bytes one print call may carry (default X11).
const MAX_PDF_BYTES: usize = 256 * 1024 * 1024;

/// Refuses anything that is not a PDF.
pub(crate) fn check_pdf_bytes(bytes: &[u8]) -> Result<(), String> {
    if bytes.is_empty() {
        return Err("There is nothing to print.".into());
    }
    if bytes.len() > MAX_PDF_BYTES {
        return Err("That document is too large to print.".into());
    }
    if !bytes.starts_with(b"%PDF-") {
        return Err("Only PDF files can be printed.".into());
    }
    Ok(())
}

/// Checks the bytes and returns the safe file name.
pub(crate) fn check_request(bytes: &[u8], name: &str) -> Result<String, String> {
    check_pdf_bytes(bytes)?;
    preview_name(name)
}

/// What the fallback tries, in order: Preview first, then whatever the Mac opens a PDF with.
pub(crate) fn fallback_order() -> [&'static str; 2] {
    ["Preview", "default"]
}

/// The arguments for `/usr/bin/open` for one step of the fallback.
fn open_args(step: &str, file: &str) -> Vec<String> {
    if step == "default" {
        vec![file.to_string()]
    } else {
        vec!["-a".to_string(), step.to_string(), file.to_string()]
    }
}

#[cfg(target_os = "macos")]
mod macos {
    use objc2::{
        msg_send,
        rc::{Allocated, Retained},
        runtime::{AnyClass, AnyObject, Bool},
        MainThreadMarker,
    };
    use objc2_app_kit::{NSPrintInfo, NSPrintOperation};
    use objc2_foundation::{NSCopying, NSData, NSString};

    // PDFKit is not linked by anything else; this line makes the loader bring it in, so the
    // class lookup below finds `PDFDocument`. It is a link flag, not a crate.
    #[link(name = "PDFKit", kind = "framework")]
    extern "C" {}

    /// How the main-thread step ended.
    pub enum Outcome {
        Printed,
        Cancelled,
        /// PDFKit or the main thread could not be used: take the fallback.
        Unavailable,
    }

    /// PDFKit's `kPDFPrintPageScaleDownToFit`.
    const SCALE_DOWN_TO_FIT: isize = 2;

    /// Shows the Print panel for the PDF and blocks (inside AppKit's own modal loop) until the
    /// person prints or cancels. Must run on the main thread.
    pub fn print_on_main(bytes: &[u8], name: &str) -> Outcome {
        if MainThreadMarker::new().is_none() {
            return Outcome::Unavailable;
        }
        let Some(class) = AnyClass::get(c"PDFDocument") else {
            return Outcome::Unavailable;
        };
        let data = NSData::with_bytes(bytes);
        let allocated: Allocated<AnyObject> = unsafe { msg_send![class, alloc] };
        let document: Option<Retained<AnyObject>> =
            unsafe { msg_send![allocated, initWithData: &*data] };
        let Some(document) = document else {
            return Outcome::Unavailable;
        };
        let print_info = NSPrintInfo::sharedPrintInfo().copy();
        let operation: Option<Retained<NSPrintOperation>> = unsafe {
            msg_send![
                &*document,
                printOperationForPrintInfo: &*print_info,
                scalingMode: SCALE_DOWN_TO_FIT,
                autoRotate: Bool::YES
            ]
        };
        let Some(operation) = operation else {
            return Outcome::Unavailable;
        };
        operation.setJobTitle(Some(&NSString::from_str(name)));
        operation.setShowsPrintPanel(true);
        operation.setShowsProgressPanel(true);
        if operation.runOperation() {
            Outcome::Printed
        } else {
            Outcome::Cancelled
        }
    }
}

/// Writes the PDF to a temporary file and opens it, Preview first. Returns when one step worked.
fn open_in_viewer(bytes: &[u8], name: &str) -> Result<(), String> {
    let dir = std::env::temp_dir()
        .join("personal-word-preview")
        .join(uuid::Uuid::new_v4().to_string());
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let file = dir.join(name);
    std::fs::write(&file, bytes).map_err(|e| e.to_string())?;
    let file = file.display().to_string();
    let mut last = "Nothing could open the PDF.".to_string();
    for step in fallback_order() {
        #[cfg(target_os = "macos")]
        let tried = std::process::Command::new("/usr/bin/open")
            .args(open_args(step, &file))
            .status()
            .map_err(|e| e.to_string())
            .and_then(|s| {
                if s.success() {
                    Ok(())
                } else {
                    Err(format!("open ({step}) failed: {s}"))
                }
            });
        #[cfg(not(target_os = "macos"))]
        let tried: Result<(), String> = {
            let _ = open_args(step, &file);
            Err("Printing is only built for the Mac.".to_string())
        };
        match tried {
            Ok(()) => return Ok(()),
            Err(e) => last = e,
        }
    }
    Err(last)
}

/// Prints a PDF. Returns "printed", "cancelled" (the panel was shown and closed without
/// printing) or "preview" (the Print panel could not be used and the PDF was opened instead).
#[tauri::command]
pub async fn print_pdf(
    app: tauri::AppHandle,
    bytes: Vec<u8>,
    name: String,
) -> Result<String, String> {
    let name = check_request(&bytes, &name)?;

    #[cfg(target_os = "macos")]
    {
        // A synchronous command may itself be on the main thread, where waiting for
        // run_on_main_thread would wait on itself; this async command waits on a channel.
        let (tx, rx) = std::sync::mpsc::sync_channel(1);
        let queued = app.run_on_main_thread({
            let name = name.clone();
            move || {
                let outcome = macos::print_on_main(&bytes, &name);
                let _ = tx.send((outcome, bytes));
            }
        });
        if queued.is_ok() {
            if let Ok((outcome, bytes)) = rx.recv() {
                return match outcome {
                    macos::Outcome::Printed => Ok("printed".into()),
                    macos::Outcome::Cancelled => Ok("cancelled".into()),
                    macos::Outcome::Unavailable => {
                        open_in_viewer(&bytes, &name)?;
                        Ok("preview".into())
                    }
                };
            }
        }
        Err("The Print panel could not be reached.".into())
    }

    #[cfg(not(target_os = "macos"))]
    {
        let _ = (app, bytes, name);
        Err("Printing is only built for the Mac.".into())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn check_pdf_bytes_refuses_empty_non_pdf_and_huge_input() {
        assert!(check_pdf_bytes(&[]).is_err());
        assert!(check_pdf_bytes(b"PK\x03\x04 not a pdf").is_err());
        assert!(check_pdf_bytes(b"%PDF").is_err());
        let mut huge = vec![b'x'; MAX_PDF_BYTES + 1];
        huge[..5].copy_from_slice(b"%PDF-");
        assert!(check_pdf_bytes(&huge).is_err());
    }

    #[test]
    fn check_pdf_bytes_accepts_a_pdf_header_plus_bytes() {
        assert!(check_pdf_bytes(b"%PDF-1.7\n1 0 obj").is_ok());
        assert_eq!(
            check_request(b"%PDF-1.7\n1 0 obj", "Essay.pdf").unwrap(),
            "Essay.pdf"
        );
    }

    #[test]
    fn the_name_goes_through_preview_name() {
        let pdf = b"%PDF-1.7\n";
        for bad in ["", "../x.pdf", "a/b.pdf", ".hidden.pdf", "run.command", "noext"] {
            assert!(check_request(pdf, bad).is_err(), "{bad:?} should be refused");
        }
    }

    #[test]
    fn fallback_tries_preview_then_the_default_app() {
        assert_eq!(fallback_order(), ["Preview", "default"]);
        assert_eq!(
            open_args("Preview", "/tmp/a.pdf"),
            vec!["-a", "Preview", "/tmp/a.pdf"]
        );
        assert_eq!(open_args("default", "/tmp/a.pdf"), vec!["/tmp/a.pdf"]);
    }

    /// Proves the link line works: without it the class is not in the process and this fails.
    #[cfg(target_os = "macos")]
    #[test]
    fn pdfkit_class_is_found_through_the_link_line() {
        assert!(objc2::runtime::AnyClass::get(c"PDFDocument").is_some());
    }
}
