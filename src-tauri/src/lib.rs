#[cfg(feature = "native-smoke")]
mod smoke;
mod lookup;
mod zotero;
mod assets;
mod dropped;
mod fonts;
mod store;
mod sysfonts;
// MY06 native seams: one file per later feature.
mod appicon;
mod backup;
mod clipboard;
mod dock;
mod health;
mod menu;
mod peek;
mod print_pdf;
mod quit;
mod recovery_copy;
mod search;
mod shell;
mod sources;
mod trash;
mod typst_export;
// Layout L1 print probe: the command is registered only in native-smoke builds.
#[cfg_attr(not(feature = "native-smoke"), allow(dead_code))]
mod printing;
use std::sync::{
    atomic::{AtomicBool, Ordering},
    Mutex, RwLock,
};
use store::{Change, Listing, Project, Store, Version};
use tauri::{Emitter, Manager};
/// How often saved projects get their project.json and text copies rewritten.
const MIRROR_INTERVAL: std::time::Duration = std::time::Duration::from_secs(3);
/// The store, a lock that keeps portable-copy passes in order, and one that library searches share.
struct State(Mutex<Store>, Mutex<()>, RwLock<()>);
struct ExitAllowed(AtomicBool);
#[derive(Default)]
struct PendingLinks(Mutex<Vec<String>>);

#[tauri::command]
fn take_open_links(state: tauri::State<PendingLinks>) -> Result<Vec<String>, String> {
    let mut pending = state.0.lock().map_err(|err| err.to_string())?;
    Ok(std::mem::take(&mut *pending))
}
struct InstanceLock(std::fs::File);
impl InstanceLock {
    fn release(&self) {
        #[cfg(unix)]
        unsafe { libc::flock(std::os::fd::AsRawFd::as_raw_fd(&self.0), libc::LOCK_UN); }
    }
}
impl Drop for InstanceLock {
    fn drop(&mut self) {
        self.release();
    }
}
/// The last act on the main thread: gives the library to the next start of the app, because a dead
/// backup disk can keep this process alive after its window is gone. The three locks of `State` are
/// taken first and never given back, so nothing of ours writes there afterwards. If one is in use
/// the library stays taken until the process ends: quitting does not wait for this.
fn close_library(state: &State, library: &InstanceLock) {
    let Ok(mirrors) = state.1.try_lock() else { return };
    let Ok(store) = state.0.try_lock() else { return };
    let Ok(scans) = state.2.try_write() else { return };
    std::mem::forget((mirrors, store, scans));
    library.release();
}
/// Runs a mirror pass and returns the first failure, so callers can block on it.
fn sync_mirrors(state: &State, only: Option<&str>) -> Result<(), String> {
    store::sync_mirrors(&state.0, &state.1, only)
        .into_iter()
        .map(|(_, r)| r)
        .collect()
}
#[cfg(feature = "native-smoke")]
fn sync_mirrors_for_close(state: &State) -> Result<(), String> {
    store::sync_mirrors_for_close(&state.0, &state.1)
        .into_iter()
        .map(|(_, result)| result)
        .collect()
}
#[cfg(not(feature = "native-smoke"))]
fn sync_mirrors_for_close(state: &State) -> Result<(), String> {
    sync_mirrors(state, None)
}
/// What must be on disk before the app goes. The readable copies come first, on the writing's own
/// disk, and only their failure stops a quit; the backup disk is waited for `limit` at most.
fn finish_writing(state: &State, limit: std::time::Duration) -> Result<(), String> {
    sync_mirrors_for_close(state)?;
    backup::wait_for_backups(limit);
    // For a save that landed during the wait. Nothing to do otherwise.
    sync_mirrors_for_close(state)
}
/// Not on the main thread, so the window still answers during the wait.
#[tauri::command]
async fn finish_quit(app: tauri::AppHandle) -> Result<(), String> {
    backup::on_worker(move || finish_and_exit(&app)).await
}
fn finish_and_exit(app: &tauri::AppHandle) -> Result<(), String> {
    let allowed = app.state::<ExitAllowed>();
    if let Err(error) = finish_writing(&app.state::<State>(), backup::QUIT_WAIT) {
        #[cfg(feature = "native-smoke")]
        if crate::smoke::take_fault(crate::smoke::Fault::BypassCloseGuard) {
            // Negative control: exit only after the normal close mirror path reports failure.
            allowed.0.store(true, Ordering::SeqCst);
            app.exit(0);
            return Ok(());
        }
        // A waiting Dock/log-out quit is answered "no", so the app stays open for Retry too.
        quit::answer(app, false);
        return Err(error);
    }
    // Like a failed save, a failed portable copy keeps the app open so Retry can repair it.
    allowed.0.store(true, Ordering::SeqCst);
    // A waiting Dock/log-out quit is answered "yes" only now, after the portable copies.
    quit::answer(app, true);
    app.exit(0);
    Ok(())
}
#[tauri::command]
fn list_projects(state: tauri::State<State>) -> Result<Listing, String> {
    state.0.lock().map_err(|e| e.to_string())?.list()
}
#[tauri::command]
fn read_library(state: tauri::State<State>) -> Result<Option<String>, String> {
    state.0.lock().map_err(|e| e.to_string())?.read_library()
}
#[tauri::command]
fn write_library(data: String, state: tauri::State<State>) -> Result<(), String> {
    state.0.lock().map_err(|e| e.to_string())?.write_library(&data)
}
#[tauri::command]
fn delete_project(id: String, state: tauri::State<State>) -> Result<(), String> {
    state.0.lock().map_err(|e| e.to_string())?.delete(&id)
}
#[tauri::command]
fn load_project(id: String, state: tauri::State<State>) -> Result<Project, String> {
    state.0.lock().map_err(|e| e.to_string())?.load(&id)
}
#[tauri::command]
fn read_project(id: String, state: tauri::State<State>) -> Result<Option<Project>, String> {
    state.0.lock().map_err(|e| e.to_string())?.read_project(&id)
}
#[tauri::command]
fn save_changes(change: Change, state: tauri::State<State>) -> Result<(), String> {
    state
        .0
        .lock()
        .map_err(|e| e.to_string())?
        .save_changes(&change)
}
#[tauri::command]
fn stage_assets(
    project_id: String,
    assets: Vec<assets::AssetUpload>,
    state: tauri::State<State>,
) -> Result<Vec<assets::AssetMeta>, String> {
    state.0.lock().map_err(|e| e.to_string())?.stage_assets(&project_id, &assets)
}
/// A complete project file. The body is `store::decode_import`'s run of bytes, not JSON.
#[tauri::command]
fn import_complete(request: tauri::ipc::Request, state: tauri::State<State>) -> Result<(), String> {
    let tauri::ipc::InvokeBody::Raw(body) = request.body() else { return Err("Nothing to import.".into()) };
    let bundle = store::decode_import(body)?;
    state.0.lock().map_err(|e| e.to_string())?.import_complete(bundle)
}
#[tauri::command]
fn create_project_with_assets(
    change: Change,
    assets: Vec<assets::AssetUpload>,
    state: tauri::State<State>,
) -> Result<(), String> {
    state
        .0
        .lock()
        .map_err(|e| e.to_string())?
        .create_project_with_assets(&change, &assets)
}
/// Raw image bytes, without JSON number arrays.
#[tauri::command]
fn read_asset(
    project_id: String,
    asset_id: String,
    state: tauri::State<State>,
) -> Result<tauri::ipc::Response, String> {
    let bytes = state
        .0
        .lock()
        .map_err(|e| e.to_string())?
        .read_asset(&project_id, &asset_id)?;
    Ok(tauri::ipc::Response::new(bytes))
}
#[tauri::command]
fn flush_mirrors(id: String, state: tauri::State<State>) -> Result<(), String> {
    sync_mirrors(&state, Some(&id))
}
#[tauri::command]
fn create_snapshot(id: String, name: String, state: tauri::State<State>) -> Result<String, String> {
    state
        .0
        .lock()
        .map_err(|e| e.to_string())?
        .snapshot(&id, &name)
}
#[tauri::command]
fn list_versions(
    id: String,
    history: bool,
    state: tauri::State<State>,
) -> Result<Vec<Version>, String> {
    state
        .0
        .lock()
        .map_err(|e| e.to_string())?
        .versions(&id, history)
}
#[tauri::command]
fn load_version(
    id: String,
    key: String,
    history: bool,
    state: tauri::State<State>,
) -> Result<Project, String> {
    state
        .0
        .lock()
        .map_err(|e| e.to_string())?
        .version(&id, &key, history)
}
#[tauri::command]
fn export_file(path: String, data: String) -> Result<(), String> {
    store::atomic(std::path::Path::new(&path), data.as_bytes())
}
#[tauri::command]
fn export_bytes(request: tauri::ipc::Request) -> Result<(), String> {
    // The bytes come as they are: as a JSON list of numbers a large project file would take gigabytes on the way.
    let tauri::ipc::InvokeBody::Raw(data) = request.body() else { return Err("Nothing to write.".into()) };
    use base64::{engine::general_purpose::STANDARD, Engine};
    let path = request.headers().get("path").and_then(|p| String::from_utf8(STANDARD.decode(p).ok()?).ok()).ok_or("No place to write to.")?;
    store::atomic(std::path::Path::new(&path), data)
}
#[tauri::command]
fn storage_path(state: tauri::State<State>) -> Result<String, String> {
    Ok(state
        .0
        .lock()
        .map_err(|e| e.to_string())?
        .root
        .display()
        .to_string())
}
pub fn run() {
    let builder = tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        // Managed before build: a link can arrive before setup runs.
        .manage(PendingLinks::default())
        .setup(|app| {
            let root = app.path().app_data_dir()?.join("projects");
            #[cfg(feature = "native-smoke")]
            let root = std::env::var("FOLIO_SMOKE_DIR")
                .map(|dir| std::path::PathBuf::from(dir).join("projects"))
                .unwrap_or(root);
            backup::inside_rehearsal(std::env::var_os("WRITING_SOFTWARE_REHEARSAL_ROOT").as_deref(), &root)?;
            std::fs::create_dir_all(&root)?;
            let lock_path = root.join(".personal-word-instance.lock");
            let lock = std::fs::OpenOptions::new()
                .write(true)
                .create(true)
                .truncate(false)
                .open(&lock_path)
                ?;
            #[cfg(unix)]
            let lock_result = unsafe { libc::flock(std::os::fd::AsRawFd::as_raw_fd(&lock), libc::LOCK_EX | libc::LOCK_NB) };
            #[cfg(not(unix))]
            let lock_result = 0;
            if lock_result != 0 {
                return Err(std::io::Error::other("Another Writing Software process is already using this writing library. Close it before opening another copy." ).into());
            }
            app.manage(InstanceLock(lock));
            app.manage(State(
                Mutex::new(Store::new(root).map_err(std::io::Error::other)?),
                Mutex::new(()),
                RwLock::new(()),
            ));
            app.manage(ExitAllowed(AtomicBool::new(false)));
            app.manage(dropped::DroppedPaths::default());
            let handle = app.handle().clone();
            std::thread::spawn(move || loop {
                std::thread::sleep(MIRROR_INTERVAL);
                let state = handle.state::<State>();
                for (id, result) in store::sync_mirrors(&state.0, &state.1, None) {
                    let _ = handle.emit(
                        "folio:mirror-status",
                        serde_json::json!({ "id": id, "error": result.err() }),
                    );
                }
            });
            #[cfg(all(feature = "native-smoke", target_os = "macos"))]
            if std::env::var_os("FOLIO_SMOKE_DIR").is_some() {
                let config = app
                    .config()
                    .app
                    .windows
                    .iter()
                    .find(|window| window.label == "main")
                    .cloned()
                    .ok_or_else(|| std::io::Error::other("Native diagnostics require the configured main window"))?;
                let identifier = smoke::required_data_store_identifier().map_err(std::io::Error::other)?;
                tauri::WebviewWindowBuilder::from_config(app.handle(), &config)?
                    .data_store_identifier(identifier)
                    .build()?;
            }
            Ok(())
        });
    #[cfg(feature = "native-smoke")]
    let builder = smoke::configure(builder).invoke_handler(tauri::generate_handler![
        take_open_links,
        list_projects,
        read_library,
        write_library,
        load_project,
        read_project,
        save_changes,
        flush_mirrors,
        stage_assets,
        create_project_with_assets,
        import_complete,
        read_asset,
        create_snapshot,
        list_versions,
        load_version,
        storage_path,
        finish_quit,
        export_file,
        export_bytes,
        delete_project,
        lookup::lookup_fetch,
        typst_export::typst_pdf,
        zotero::zotero_read,
        dropped::read_dropped_file,
        dropped::read_dropped_pdf,
        fonts::font_add,
        fonts::font_list,
        fonts::font_read,
        fonts::font_remove,
        sysfonts::system_font_families,
        sysfonts::system_font_file,
        trash::list_trash,
        trash::restore_project,
        trash::trash_mark,
        trash::trash_now,
        trash::sweep_trash,
        backup::backup_now,
        backup::default_backup_folder,
        recovery_copy::keep_recovery_copy,
        backup::list_backups,
        backup::read_backup,
        backup::read_backup_file,
        search::search_projects,
        peek::peek_project,
        health::project_health,
        sources::folder_sources,
        shell::open_external,
        shell::reveal_path,
        shell::open_in_preview,
        print_pdf::print_pdf,
        menu::set_app_menu,
        appicon::set_dock_icon,
        clipboard::clipboard_action,
        dock::set_dock_recent,
        smoke::smoke_report,
        smoke::diagnostic_profile_identity,
        smoke::smoke_close_window,
        smoke::smoke_progress,
        smoke::smoke_snapshot,
        smoke::arm_fault,
        smoke::arm_checkpoint,
        smoke::seed_durability_metadata,
        smoke::verify_safety_snapshot,
        smoke::sqlite_sync_settings,
        smoke::mark_mirrors_pending,
        smoke::smoke_beta_fixture,
        printing::render_pdf
    ]);
    #[cfg(not(feature = "native-smoke"))]
    let builder = builder.invoke_handler(tauri::generate_handler![
        take_open_links,
        list_projects,
        read_library,
        write_library,
        load_project,
        read_project,
        save_changes,
        flush_mirrors,
        stage_assets,
        create_project_with_assets,
        import_complete,
        read_asset,
        create_snapshot,
        list_versions,
        load_version,
        storage_path,
        finish_quit,
        export_file,
        export_bytes,
        delete_project,
        lookup::lookup_fetch,
        typst_export::typst_pdf,
        zotero::zotero_read,
        dropped::read_dropped_file,
        dropped::read_dropped_pdf,
        fonts::font_add,
        fonts::font_list,
        fonts::font_read,
        fonts::font_remove,
        sysfonts::system_font_families,
        sysfonts::system_font_file,
        trash::list_trash,
        trash::restore_project,
        trash::trash_mark,
        trash::trash_now,
        trash::sweep_trash,
        backup::backup_now,
        backup::default_backup_folder,
        recovery_copy::keep_recovery_copy,
        backup::list_backups,
        backup::read_backup,
        backup::read_backup_file,
        search::search_projects,
        peek::peek_project,
        health::project_health,
        sources::folder_sources,
        shell::open_external,
        shell::reveal_path,
        shell::open_in_preview,
        print_pdf::print_pdf,
        menu::set_app_menu,
        appicon::set_dock_icon,
        clipboard::clipboard_action,
        dock::set_dock_recent,
    ]);
    // The one window-event handler for both builds: remember the latest drop's
    // paths so read_dropped_file can read only those.
    let builder = builder.on_window_event(|window, event| {
        if let tauri::WindowEvent::DragDrop(tauri::DragDropEvent::Drop { paths, .. }) = event {
            if let Ok(mut dropped) = window.state::<dropped::DroppedPaths>().0.lock() {
                *dropped = paths.clone();
            }
        }
        #[cfg(feature = "native-smoke")]
        if matches!(event, tauri::WindowEvent::CloseRequested { .. }) {
            smoke::record_window_close();
        }
    });
    // Only native diagnostics adjust the generated window configuration.
    #[allow(unused_mut)]
    let mut context = tauri::generate_context!();
    #[cfg(feature = "native-smoke")]
    if std::env::var_os("FOLIO_SMOKE_DIR").is_some() {
        if context.config().identifier != "com.folio.smoke" {
            panic!("Native diagnostics require the com.folio.smoke app identifier");
        }
        // Tauri does not carry a window config's data_store_identifier into the
        // webview, so setup creates the main window with the isolated store.
        #[cfg(target_os = "macos")]
        {
            smoke::required_data_store_identifier()
                .expect("Native diagnostics require an isolated WebKit data-store identifier");
            context
                .config_mut()
                .app
                .windows
                .iter_mut()
                .find(|window| window.label == "main")
                .expect("Native diagnostics require the configured main window")
                .create = false;
        }
    }
    let app = builder.build(context).expect("Could not launch Writing Software");
    // Dock Quit, log-out and shut-down are AppKit's terminate:; see quit.rs.
    #[cfg(feature = "dock-quit-save")]
    quit::install(&app);
    // Recent projects on the Dock icon, and the fallback that shows the hidden-at-launch window.
    dock::install(&app);
    app
        .run(|app, event| {
            // try_state: a URL event can arrive before setup has managed InstanceLock.
            let instance_lock = app.try_state::<InstanceLock>();
            if let (tauri::RunEvent::Exit, Some(library), Some(state)) = (&event, &instance_lock, app.try_state::<State>()) {
                close_library(&state, library);
            }
            // A link opened with the app (macOS only): hand the URLs to the page.
            #[cfg(target_os = "macos")]
            if let tauri::RunEvent::Opened { urls } = &event {
                let urls: Vec<String> = urls.iter().map(|u| u.to_string()).collect();
                // Retain startup links until the webview listener can retrieve them.
                if let Some(links) = app.try_state::<PendingLinks>() {
                    if let Ok(mut pending) = links.0.lock() {
                        pending.extend(urls.iter().cloned());
                    }
                }
                let _ = app.emit("folio:open-link", urls);
            }
            if let tauri::RunEvent::ExitRequested { api, .. } = event {
                // try_state: an exit can be requested before setup has managed ExitAllowed.
                if !app.try_state::<ExitAllowed>().is_some_and(|allowed| allowed.0.load(Ordering::SeqCst)) {
                    api.prevent_exit();
                    let _ = app.emit("folio:quit-requested", ());
                }
            }
        });
}

#[cfg(all(test, unix))]
mod instance_lock_tests {
    use std::os::fd::AsRawFd;

    #[test]
    fn advisory_lock_rejects_a_second_handle_and_releases_on_drop() {
        let temp = tempfile::tempdir().unwrap();
        let path = temp.path().join(".personal-word-instance.lock");
        let first = std::fs::OpenOptions::new().write(true).create(true).truncate(false).open(&path).unwrap();
        assert_eq!(unsafe { libc::flock(first.as_raw_fd(), libc::LOCK_EX | libc::LOCK_NB) }, 0);
        let second = std::fs::OpenOptions::new().write(true).create(true).truncate(false).open(&path).unwrap();
        assert_ne!(unsafe { libc::flock(second.as_raw_fd(), libc::LOCK_EX | libc::LOCK_NB) }, 0);
        drop(first);
        assert_eq!(unsafe { libc::flock(second.as_raw_fd(), libc::LOCK_EX | libc::LOCK_NB) }, 0);
    }
}
