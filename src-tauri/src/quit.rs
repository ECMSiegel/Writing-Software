//! Quit paths that AppKit starts itself: Quit from the Dock icon's menu, log-out, restart and
//! shut-down all call `terminate:`, which never reaches the page's save flush. The menu Quit and
//! Cmd+Q are ordinary items (see menu.rs) and keep their own path through `ExitRequested`.
//!
//! tao's app delegate has no `applicationShouldTerminate:`. After the app is built (so that tao's
//! delegate class exists) we add one to that class at run time with the objc2 runtime API that is
//! already enabled. It answers "later", asks the page to save (the same `folio:quit-requested`
//! event the menu Quit uses) and `finish_quit` tells AppKit "yes" once the portable copies are
//! written (or "no" if they failed, so the app stays open for Retry like the menu path).
//! A watchdog ends the process after `TIMEOUT_MS` if the page never answers, so this can never
//! block log-out or leave the app unquittable. Not verified in a native app: see notes/MY65.md.

use std::sync::atomic::{AtomicBool, Ordering};

pub const TIMEOUT_MS: u64 = 8_000;

/// What `applicationShouldTerminate:` answers.
#[derive(Debug, PartialEq, Eq)]
pub enum Verdict {
    /// Terminate right away (the save already ran, or there is nothing to save yet).
    Now,
    /// Wait; `start` is true only for the first request (ask the page to save once).
    Later { start: bool },
}

pub fn verdict(exit_allowed: bool, pending: bool) -> Verdict {
    if exit_allowed {
        Verdict::Now
    } else {
        Verdict::Later { start: !pending }
    }
}

#[derive(Debug, PartialEq, Eq)]
pub enum Watch {
    /// Nothing is waiting any more; the watchdog stops.
    Stop,
    Wait,
    /// The page did not answer in time: let the system end the app.
    Force,
}

pub fn watch(pending: bool, waited_ms: u64) -> Watch {
    if !pending {
        Watch::Stop
    } else if waited_ms >= TIMEOUT_MS {
        Watch::Force
    } else {
        Watch::Wait
    }
}

#[derive(Debug, PartialEq, Eq)]
pub enum Reply {
    /// No terminate request is waiting: do nothing.
    Nothing,
    Yes,
    No,
}

pub fn reply(was_pending: bool, saved_ok: bool) -> Reply {
    match (was_pending, saved_ok) {
        (false, _) => Reply::Nothing,
        (true, true) => Reply::Yes,
        (true, false) => Reply::No,
    }
}

static PENDING: AtomicBool = AtomicBool::new(false);

/// Called by `finish_quit` after the save: answers a waiting AppKit terminate request, if any.
pub fn answer(app: &tauri::AppHandle, saved_ok: bool) {
    let r = reply(PENDING.swap(false, Ordering::SeqCst), saved_ok);
    #[cfg(target_os = "macos")]
    if r != Reply::Nothing {
        let yes = r == Reply::Yes;
        let _ = app.run_on_main_thread(move || macos::reply_to_terminate(yes));
    }
    #[cfg(not(target_os = "macos"))]
    let _ = (app, r);
}

#[cfg_attr(not(feature = "dock-quit-save"), allow(dead_code))]
/// Call once after `Builder::build`, before `run`, on the main thread.
pub fn install(app: &tauri::App) {
    #[cfg(target_os = "macos")]
    macos::install(app.handle().clone());
    #[cfg(not(target_os = "macos"))]
    let _ = app;
}

#[cfg(target_os = "macos")]
#[cfg_attr(not(feature = "dock-quit-save"), allow(dead_code))]
mod macos {
    use super::*;
    use objc2::ffi::class_addMethod;
    use objc2::runtime::{AnyClass, AnyObject, Imp, Sel};
    use objc2::{msg_send, sel, MainThreadMarker};
    use objc2_app_kit::NSApplication;
    use std::sync::OnceLock;
    use tauri::{Emitter, Manager};

    static HANDLE: OnceLock<tauri::AppHandle> = OnceLock::new();
    // NSApplicationTerminateReply: 0 cancel, 1 now, 2 later.
    const NOW: usize = 1;
    const LATER: usize = 2;

    extern "C" fn should_terminate(_this: *mut AnyObject, _sel: Sel, _sender: *mut AnyObject) -> usize {
        let Some(app) = HANDLE.get() else { return NOW };
        let Some(allowed) = app.try_state::<crate::ExitAllowed>() else { return NOW };
        match verdict(allowed.0.load(Ordering::SeqCst), PENDING.load(Ordering::SeqCst)) {
            Verdict::Now => NOW,
            Verdict::Later { start } => {
                PENDING.store(true, Ordering::SeqCst);
                if start {
                    let _ = app.emit("folio:quit-requested", ());
                    std::thread::spawn(|| {
                        let step = 100;
                        let mut waited = 0;
                        loop {
                            match watch(PENDING.load(Ordering::SeqCst), waited) {
                                Watch::Stop => return,
                                Watch::Force => std::process::exit(0),
                                Watch::Wait => {}
                            }
                            std::thread::sleep(std::time::Duration::from_millis(step));
                            waited += step;
                        }
                    });
                }
                LATER
            }
        }
    }

    pub fn reply_to_terminate(yes: bool) {
        if let Some(mtm) = MainThreadMarker::new() {
            let app = NSApplication::sharedApplication(mtm);
            app.replyToApplicationShouldTerminate(yes);
        }
    }

    pub fn install(app: tauri::AppHandle) {
        let Some(mtm) = MainThreadMarker::new() else { return };
        let ns_app = NSApplication::sharedApplication(mtm);
        let delegate: *mut AnyObject = unsafe { msg_send![&*ns_app, delegate] };
        if delegate.is_null() {
            return;
        }
        let class: &'static AnyClass = unsafe { (*delegate).class() };
        let selector = sel!(applicationShouldTerminate:);
        // Never replace a method that already exists (a future tao may add its own).
        if class.name().to_bytes() != b"TaoAppDelegateParent" || class.instance_method(selector).is_some() {
            return;
        }
        let _ = HANDLE.set(app);
        let imp: Imp = unsafe {
            std::mem::transmute::<extern "C" fn(*mut AnyObject, Sel, *mut AnyObject) -> usize, Imp>(should_terminate)
        };
        let added = unsafe {
            class_addMethod(class as *const AnyClass as *mut AnyClass, selector, imp, c"Q@:@".as_ptr()).as_bool()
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

    #[test]
    fn first_request_asks_the_page_to_save_and_waits() {
        assert_eq!(verdict(false, false), Verdict::Later { start: true });
    }

    #[test]
    fn a_second_request_waits_without_asking_again() {
        assert_eq!(verdict(false, true), Verdict::Later { start: false });
    }

    #[test]
    fn after_the_save_termination_goes_ahead() {
        assert_eq!(verdict(true, false), Verdict::Now);
        assert_eq!(verdict(true, true), Verdict::Now);
    }

    #[test]
    fn watchdog_waits_then_forces_then_stops() {
        assert_eq!(watch(true, 0), Watch::Wait);
        assert_eq!(watch(true, TIMEOUT_MS - 1), Watch::Wait);
        assert_eq!(watch(true, TIMEOUT_MS), Watch::Force);
        assert_eq!(watch(false, TIMEOUT_MS * 2), Watch::Stop);
    }

    #[test]
    fn reply_follows_the_save_result_only_when_a_request_is_waiting() {
        assert_eq!(reply(false, true), Reply::Nothing);
        assert_eq!(reply(false, false), Reply::Nothing);
        assert_eq!(reply(true, true), Reply::Yes);
        assert_eq!(reply(true, false), Reply::No);
    }
}
