mod ai_copilot;
mod diagnostics;
mod docx_reader;
mod files_explorer;
mod lan_sync;
pub mod models;
pub mod storage;
mod sync;
mod watcher;
mod widgets;

use models::{
    AppSettings, CanvasCard, CanvasEdge, CreateCanvasCardInput, CreateCanvasEdgeInput,
    CreateFocusSessionInput, CreateHabitInput, CreateNoteInput, CreateTaskInput, CssSnippet, DiskUsageReport,
    DocxDocument, FocusSession, FsEntry, Habit, MountedFolder, NoteItem, OpenedFile, Profile,
    ProfilesState, RemoteWorkspace, StickyWindowState, Subtask, SyncDiffSummary, SyncLink, Task,
    TextPreviewResult, TrashedNote, UpdateCanvasCardInput, UpdateCanvasEdgeInput, UpdateNoteInput,
    UpdateTaskInput, VaultBackupResult, VaultImportSummary, ZipEntryItem,
};
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use tauri::{
    menu::{Menu, MenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    AppHandle, Emitter, Manager, State, WindowEvent,
};
use tauri_plugin_deep_link::DeepLinkExt;
use tauri_plugin_global_shortcut::{Code, GlobalShortcutExt, Modifiers, Shortcut, ShortcutState};

struct AppState {
    profiles: Mutex<ProfilesState>,
    settings: Mutex<AppSettings>,
}

fn active_vault_path(state: &State<AppState>) -> Result<PathBuf, String> {
    let guard = state.profiles.lock().map_err(|_| "Profile lock poisoned")?;
    let active = storage::get_active_profile(&guard)?;
    Ok(PathBuf::from(active.vault_path))
}

fn active_profile_id(state: &State<AppState>) -> Result<String, String> {
    let guard = state.profiles.lock().map_err(|_| "Profile lock poisoned")?;
    Ok(storage::get_active_profile(&guard)?.id)
}

// ---------------------------------------------------------------------------
// Profile & Settings Commands
// ---------------------------------------------------------------------------

#[tauri::command]
fn get_profiles_state(state: State<AppState>) -> Result<ProfilesState, String> {
    let guard = state.profiles.lock().map_err(|_| "Lock error")?;
    Ok(guard.clone())
}

#[tauri::command]
fn switch_profile(
    app: AppHandle,
    state: State<AppState>,
    vault_watcher: State<watcher::VaultWatcher>,
    profile_id: String,
) -> Result<ProfilesState, String> {
    let mut guard = state.profiles.lock().map_err(|_| "Lock error")?;
    if !guard.profiles.iter().any(|p| p.id == profile_id) {
        return Err("Profile does not exist".to_string());
    }
    guard.active_profile_id = profile_id;
    storage::save_profiles_state(&guard)?;
    let vault_path = PathBuf::from(storage::get_active_profile(&guard)?.vault_path);
    let cloned = guard.clone();
    drop(guard);
    let _ = vault_watcher.watch_vault(app.clone(), &vault_path);
    widgets::broadcast_data_change(&app, "profile");
    Ok(cloned)
}

#[tauri::command]
fn create_profile(
    app: AppHandle,
    state: State<AppState>,
    vault_watcher: State<watcher::VaultWatcher>,
    name: String,
    custom_path: Option<String>,
    accent_id: Option<String>,
) -> Result<Profile, String> {
    let mut guard = state.profiles.lock().map_err(|_| "Lock error")?;
    let profile = storage::create_profile(&mut guard, name, custom_path, accent_id)?;
    let vault_path = PathBuf::from(&profile.vault_path);
    drop(guard);
    let _ = vault_watcher.watch_vault(app.clone(), &vault_path);
    widgets::broadcast_data_change(&app, "profile");
    Ok(profile)
}

#[tauri::command]
fn rename_profile(
    app: AppHandle,
    state: State<AppState>,
    profile_id: String,
    name: String,
    accent_id: Option<String>,
) -> Result<ProfilesState, String> {
    let mut guard = state.profiles.lock().map_err(|_| "Lock error")?;
    let next = storage::rename_profile(&mut guard, &profile_id, name, accent_id)?;
    drop(guard);
    widgets::broadcast_data_change(&app, "profile");
    Ok(next)
}

#[tauri::command]
fn remove_profile(
    app: AppHandle,
    state: State<AppState>,
    vault_watcher: State<watcher::VaultWatcher>,
    profile_id: String,
) -> Result<ProfilesState, String> {
    let mut guard = state.profiles.lock().map_err(|_| "Lock error")?;
    let next = storage::remove_profile(&mut guard, &profile_id)?;
    let vault_path = PathBuf::from(storage::get_active_profile(&next)?.vault_path);
    drop(guard);
    let _ = vault_watcher.watch_vault(app.clone(), &vault_path);
    widgets::broadcast_data_change(&app, "profile");
    Ok(next)
}

#[tauri::command]
fn update_profile_cover(
    app: AppHandle,
    state: State<AppState>,
    profile_id: String,
    cover_preset: Option<String>,
    cover_color: Option<String>,
    source_image_path: Option<String>,
    clear_image: Option<bool>,
) -> Result<ProfilesState, String> {
    let mut guard = state.profiles.lock().map_err(|_| "Lock error")?;
    let next = storage::update_profile_cover(
        &mut guard,
        &profile_id,
        cover_preset,
        cover_color,
        source_image_path,
        clear_image.unwrap_or(false),
    )?;
    drop(guard);
    widgets::broadcast_data_change(&app, "profile");
    Ok(next)
}

// ---------------------------------------------------------------------------
// Offline Spatial Canvas Commands
// ---------------------------------------------------------------------------

#[tauri::command]
fn list_canvas_cards(state: State<AppState>) -> Result<Vec<CanvasCard>, String> {
    let vault = active_vault_path(&state)?;
    let conn = storage::open_profile_db(&vault)?;
    storage::list_canvas_cards(&conn)
}

#[tauri::command]
fn create_canvas_card(
    app: AppHandle,
    state: State<AppState>,
    input: CreateCanvasCardInput,
) -> Result<CanvasCard, String> {
    let vault = active_vault_path(&state)?;
    let conn = storage::open_profile_db(&vault)?;
    let card = storage::create_canvas_card(&conn, &vault, input)?;
    widgets::broadcast_data_change(&app, "canvas");
    Ok(card)
}

#[tauri::command]
fn update_canvas_card(
    app: AppHandle,
    state: State<AppState>,
    input: UpdateCanvasCardInput,
) -> Result<CanvasCard, String> {
    let vault = active_vault_path(&state)?;
    let conn = storage::open_profile_db(&vault)?;
    let card = storage::update_canvas_card(&conn, &vault, input)?;
    widgets::broadcast_data_change(&app, "canvas");
    Ok(card)
}

#[tauri::command]
fn delete_canvas_card(
    app: AppHandle,
    state: State<AppState>,
    id: String,
) -> Result<(), String> {
    let vault = active_vault_path(&state)?;
    let conn = storage::open_profile_db(&vault)?;
    storage::delete_canvas_card(&conn, &vault, &id)?;
    widgets::broadcast_data_change(&app, "canvas");
    Ok(())
}

#[tauri::command]
fn list_canvas_edges(state: State<AppState>) -> Result<Vec<CanvasEdge>, String> {
    let vault = active_vault_path(&state)?;
    let conn = storage::open_profile_db(&vault)?;
    storage::list_canvas_edges(&conn)
}

#[tauri::command]
fn create_canvas_edge(
    app: AppHandle,
    state: State<AppState>,
    input: CreateCanvasEdgeInput,
) -> Result<CanvasEdge, String> {
    let vault = active_vault_path(&state)?;
    let conn = storage::open_profile_db(&vault)?;
    let edge = storage::create_canvas_edge(&conn, input)?;
    widgets::broadcast_data_change(&app, "canvas");
    Ok(edge)
}

#[tauri::command]
fn update_canvas_edge(
    app: AppHandle,
    state: State<AppState>,
    input: UpdateCanvasEdgeInput,
) -> Result<CanvasEdge, String> {
    let vault = active_vault_path(&state)?;
    let conn = storage::open_profile_db(&vault)?;
    let edge = storage::update_canvas_edge(&conn, input)?;
    widgets::broadcast_data_change(&app, "canvas");
    Ok(edge)
}

#[tauri::command]
fn delete_canvas_edge(
    app: AppHandle,
    state: State<AppState>,
    id: String,
) -> Result<(), String> {
    let vault = active_vault_path(&state)?;
    let conn = storage::open_profile_db(&vault)?;
    storage::delete_canvas_edge(&conn, &id)?;
    widgets::broadcast_data_change(&app, "canvas");
    Ok(())
}

#[tauri::command]
fn get_diagnostics_info(app: AppHandle) -> Result<diagnostics::DiagnosticsInfo, String> {
    let version = app.package_info().version.to_string();
    diagnostics::get_diagnostics_info(&version)
}

#[tauri::command]
fn get_mcp_server_info() -> Result<serde_json::Value, String> {
    let exe_path = std::env::current_exe().map_err(|e| e.to_string())?;
    let exe_dir = exe_path
        .parent()
        .ok_or_else(|| "Unable to resolve application directory".to_string())?;
    let mcp_name = if cfg!(windows) {
        "phour-mcp.exe"
    } else {
        "phour-mcp"
    };
    let direct = exe_dir.join(mcp_name);
    let in_resources = exe_dir.join("resources").join(mcp_name);
    let candidate = if direct.exists() {
        direct
    } else if in_resources.exists() {
        in_resources
    } else {
        direct
    };
    let exists = candidate.exists();
    let binary_path = candidate.to_string_lossy().to_string();
    let config_obj = serde_json::json!({
        "mcpServers": {
            "phour": {
                "command": binary_path,
                "args": []
            }
        }
    });
    let config_json = serde_json::to_string_pretty(&config_obj).map_err(|e| e.to_string())?;
    Ok(serde_json::json!({
        "binaryPath": binary_path,
        "exists": exists,
        "configJson": config_json
    }))
}

#[tauri::command]
fn save_note_asset(
    state: State<AppState>,
    source_image_path: Option<String>,
    image_data_url: Option<String>,
) -> Result<serde_json::Value, String> {
    let vault = active_vault_path(&state)?;
    let (relative_path, absolute_path) = storage::save_note_asset_to_vault(
        &vault,
        source_image_path.as_deref(),
        image_data_url.as_deref(),
    )?;
    let data_url = files_explorer::read_file_data_url(&absolute_path)?;
    Ok(serde_json::json!({
        "relativePath": relative_path,
        "absolutePath": absolute_path,
        "dataUrl": data_url,
    }))
}

#[tauri::command]
fn read_note_asset(state: State<AppState>, relative_path: String) -> Result<String, String> {
    let vault = active_vault_path(&state)?;
    let path = storage::resolve_note_asset_path(&vault, &relative_path)?;
    files_explorer::read_file_data_url(&path.to_string_lossy())
}

#[tauri::command]
async fn import_markdown_vault(
    app: AppHandle,
    state: State<'_, AppState>,
    source_dir: String,
    target_folder: Option<String>,
) -> Result<VaultImportSummary, String> {
    let vault = active_vault_path(&state)?;
    let safe_src = files_explorer::ensure_safe_path(&source_dir)?;
    let summary = tauri::async_runtime::spawn_blocking(move || {
        let conn = storage::open_profile_db(&vault)?;
        storage::import_markdown_vault(&conn, &vault, &safe_src, target_folder.as_deref())
    })
    .await
    .map_err(|e| format!("Vault import worker failed: {}", e))??;
    widgets::broadcast_data_change(&app, "notes");
    Ok(summary)
}

#[tauri::command]
fn save_ai_api_key(api_key: String) -> Result<(), String> {
    ai_copilot::save_ai_api_key(&api_key)
}

#[tauri::command]
fn has_ai_api_key() -> bool {
    ai_copilot::has_ai_api_key()
}

#[tauri::command]
fn clear_ai_api_key() -> Result<(), String> {
    ai_copilot::clear_ai_api_key()
}

#[tauri::command]
async fn list_ollama_models(endpoint: String) -> Result<Vec<String>, String> {
    ai_copilot::list_ollama_models(&endpoint).await
}

#[tauri::command]
async fn run_ai_copilot(
    request: ai_copilot::AiCopilotRequest,
) -> Result<ai_copilot::AiCopilotResponse, String> {
    ai_copilot::run_copilot(request).await
}

#[tauri::command]
fn start_lan_sync_server(
    app: AppHandle,
    state: State<AppState>,
) -> Result<lan_sync::LanSyncStatus, String> {
    let (vault, name) = {
        let guard = state.profiles.lock().map_err(|_| "Profile lock poisoned")?;
        let active = storage::get_active_profile(&guard)?;
        (PathBuf::from(active.vault_path), active.name)
    };
    lan_sync::start_server(Some(app), vault, name)
}

#[tauri::command]
fn stop_lan_sync_server() -> lan_sync::LanSyncStatus {
    lan_sync::stop_server()
}

#[tauri::command]
fn get_lan_sync_status() -> lan_sync::LanSyncStatus {
    lan_sync::get_status()
}

#[tauri::command]
fn list_trashed_notes(state: State<AppState>) -> Result<Vec<TrashedNote>, String> {
    let vault = active_vault_path(&state)?;
    storage::list_trashed_notes(&vault)
}

#[tauri::command]
fn restore_trashed_note(
    app: AppHandle,
    state: State<AppState>,
    file_name: String,
) -> Result<NoteItem, String> {
    let vault = active_vault_path(&state)?;
    let conn = storage::open_profile_db(&vault)?;
    let note = storage::restore_trashed_note(&conn, &vault, &file_name)?;
    widgets::broadcast_data_change(&app, "notes");
    Ok(note)
}

#[tauri::command]
fn update_profile_icon(
    app: AppHandle,
    state: State<AppState>,
    profile_id: String,
    icon_preset: Option<String>,
) -> Result<ProfilesState, String> {
    let mut guard = state.profiles.lock().map_err(|_| "Lock error")?;
    let next = storage::update_profile_icon(&mut guard, &profile_id, icon_preset)?;
    drop(guard);
    widgets::broadcast_data_change(&app, "profile");
    Ok(next)
}

#[tauri::command]
fn export_workspace_markdown(
    state: State<AppState>,
    dest_dir: String,
) -> Result<String, String> {
    let profile = {
        let guard = state.profiles.lock().map_err(|_| "Profile lock poisoned")?;
        storage::get_active_profile(&guard)?
    };
    let vault = std::path::PathBuf::from(&profile.vault_path);
    let conn = storage::open_profile_db(&vault)?;
    storage::export_workspace_markdown(
        &conn,
        &vault,
        &profile.name,
        std::path::Path::new(&dest_dir),
    )
}

#[tauri::command]
fn export_workspace_backup_zip(
    state: State<AppState>,
    dest_dir: String,
) -> Result<String, String> {
    let profile = {
        let guard = state.profiles.lock().map_err(|_| "Profile lock poisoned")?;
        storage::get_active_profile(&guard)?
    };
    storage::export_workspace_backup_zip(
        std::path::Path::new(&profile.vault_path),
        &profile.name,
        std::path::Path::new(&dest_dir),
    )
}

#[tauri::command]
async fn close_current_window(window: tauri::WebviewWindow) {
    if window.label() == "main" {
        let _ = window.close();
    } else {
        let _ = window.destroy();
    }
}

#[tauri::command]
fn get_app_settings(state: State<AppState>) -> Result<AppSettings, String> {
    let guard = state.settings.lock().map_err(|_| "Lock error")?;
    Ok(guard.clone())
}

#[tauri::command]
fn update_app_settings(
    app: AppHandle,
    state: State<AppState>,
    settings: AppSettings,
) -> Result<AppSettings, String> {
    let mut guard = state.settings.lock().map_err(|_| "Lock error")?;
    storage::save_settings(&settings)?;
    *guard = settings.clone();
    drop(guard);
    widgets::broadcast_data_change(&app, "settings");
    Ok(settings)
}

// ---------------------------------------------------------------------------
// Tasks Commands
// ---------------------------------------------------------------------------

#[tauri::command]
fn list_tasks(state: State<AppState>) -> Result<Vec<Task>, String> {
    let vault = active_vault_path(&state)?;
    let conn = storage::open_profile_db(&vault)?;
    storage::list_tasks(&conn)
}

#[tauri::command]
fn create_task(app: AppHandle, state: State<AppState>, input: CreateTaskInput) -> Result<Task, String> {
    let vault = active_vault_path(&state)?;
    let conn = storage::open_profile_db(&vault)?;
    let task = storage::create_task(&conn, input)?;
    widgets::broadcast_data_change(&app, "tasks");
    Ok(task)
}

#[tauri::command]
fn update_task(app: AppHandle, state: State<AppState>, input: UpdateTaskInput) -> Result<Task, String> {
    let vault = active_vault_path(&state)?;
    let conn = storage::open_profile_db(&vault)?;
    let task = storage::update_task(&conn, input)?;
    widgets::broadcast_data_change(&app, "tasks");
    Ok(task)
}

#[tauri::command]
fn delete_task(app: AppHandle, state: State<AppState>, id: String) -> Result<(), String> {
    let vault = active_vault_path(&state)?;
    let conn = storage::open_profile_db(&vault)?;
    storage::delete_task(&conn, &id)?;
    widgets::broadcast_data_change(&app, "tasks");
    Ok(())
}

// ---------------------------------------------------------------------------
// Habits Commands
// ---------------------------------------------------------------------------

#[tauri::command]
fn list_habits(state: State<AppState>) -> Result<Vec<Habit>, String> {
    let vault = active_vault_path(&state)?;
    let conn = storage::open_profile_db(&vault)?;
    storage::list_habits(&conn)
}

#[tauri::command]
fn create_habit(app: AppHandle, state: State<AppState>, input: CreateHabitInput) -> Result<Habit, String> {
    let vault = active_vault_path(&state)?;
    let conn = storage::open_profile_db(&vault)?;
    let habit = storage::create_habit(&conn, input)?;
    widgets::broadcast_data_change(&app, "habits");
    Ok(habit)
}

#[tauri::command]
fn toggle_habit_date(
    app: AppHandle,
    state: State<AppState>,
    id: String,
    date_iso: String,
) -> Result<Habit, String> {
    let vault = active_vault_path(&state)?;
    let conn = storage::open_profile_db(&vault)?;
    let habit = storage::toggle_habit_date(&conn, &id, &date_iso)?;
    widgets::broadcast_data_change(&app, "habits");
    Ok(habit)
}

#[tauri::command]
fn delete_habit(app: AppHandle, state: State<AppState>, id: String) -> Result<(), String> {
    let vault = active_vault_path(&state)?;
    let conn = storage::open_profile_db(&vault)?;
    storage::delete_habit(&conn, &id)?;
    widgets::broadcast_data_change(&app, "habits");
    Ok(())
}

// ---------------------------------------------------------------------------
// Focus Commands
// ---------------------------------------------------------------------------

#[tauri::command]
fn list_focus_sessions(state: State<AppState>) -> Result<Vec<FocusSession>, String> {
    let vault = active_vault_path(&state)?;
    let conn = storage::open_profile_db(&vault)?;
    storage::list_focus_sessions(&conn)
}

#[tauri::command]
fn create_focus_session(
    app: AppHandle,
    state: State<AppState>,
    input: CreateFocusSessionInput,
) -> Result<FocusSession, String> {
    let vault = active_vault_path(&state)?;
    let conn = storage::open_profile_db(&vault)?;
    let session = storage::create_focus_session(&conn, input)?;
    widgets::broadcast_data_change(&app, "focus");
    Ok(session)
}

// ---------------------------------------------------------------------------
// Notes & .docx Commands
// ---------------------------------------------------------------------------

#[tauri::command]
fn list_notes(state: State<AppState>) -> Result<Vec<NoteItem>, String> {
    let vault = active_vault_path(&state)?;
    let conn = storage::open_profile_db(&vault)?;
    storage::list_notes(&conn, &vault)
}

#[tauri::command]
fn get_note(state: State<AppState>, id: String) -> Result<NoteItem, String> {
    let vault = active_vault_path(&state)?;
    let conn = storage::open_profile_db(&vault)?;
    storage::get_note(&conn, &id)
}

#[tauri::command]
fn create_note(app: AppHandle, state: State<AppState>, input: CreateNoteInput) -> Result<NoteItem, String> {
    let vault = active_vault_path(&state)?;
    let conn = storage::open_profile_db(&vault)?;
    let note = storage::create_note(&conn, &vault, input)?;
    widgets::broadcast_data_change(&app, "notes");
    Ok(note)
}

#[tauri::command]
fn update_note(app: AppHandle, state: State<AppState>, input: UpdateNoteInput) -> Result<NoteItem, String> {
    let vault = active_vault_path(&state)?;
    let conn = storage::open_profile_db(&vault)?;
    let note = storage::update_note(&conn, input)?;
    widgets::broadcast_data_change(&app, "notes");
    Ok(note)
}

#[tauri::command]
fn delete_note(app: AppHandle, state: State<AppState>, id: String) -> Result<(), String> {
    let vault = active_vault_path(&state)?;
    let conn = storage::open_profile_db(&vault)?;
    storage::delete_note(&conn, &id)?;
    widgets::broadcast_data_change(&app, "notes");
    Ok(())
}

#[tauri::command]
async fn read_docx(file_path: String) -> Result<DocxDocument, String> {
    tauri::async_runtime::spawn_blocking(move || docx_reader::read_docx_file(&file_path))
        .await
        .map_err(|e| format!("DOCX worker failed: {}", e))?
}

#[tauri::command]
fn import_docx_as_note(
    app: AppHandle,
    state: State<AppState>,
    file_path: String,
) -> Result<NoteItem, String> {
    let doc = docx_reader::read_docx_file(&file_path)?;
    let title = doc
        .file_name
        .strip_suffix(".docx")
        .or_else(|| doc.file_name.strip_suffix(".DOCX"))
        .unwrap_or(&doc.file_name)
        .to_string();

    let vault = active_vault_path(&state)?;
    let conn = storage::open_profile_db(&vault)?;
    let note = storage::create_note(
        &conn,
        &vault,
        CreateNoteInput {
            title,
            content: Some(doc.markdown),
            extension: Some("md".to_string()),
            color: Some("default".to_string()),
            folder: Some(String::new()),
            pinned: Some(false),
            is_sticky: Some(false),
        },
    )?;
    widgets::broadcast_data_change(&app, "notes");
    Ok(note)
}

// ---------------------------------------------------------------------------
// Mounted PC Folders & External File Commands
// ---------------------------------------------------------------------------

#[tauri::command]
fn list_mounted_folders(state: State<AppState>) -> Result<Vec<MountedFolder>, String> {
    let vault = active_vault_path(&state)?;
    let conn = storage::open_profile_db(&vault)?;
    storage::list_mounted_folders(&conn)
}

#[tauri::command]
fn mount_folder(
    app: AppHandle,
    state: State<AppState>,
    abs_path: String,
    label: Option<String>,
) -> Result<MountedFolder, String> {
    let vault = active_vault_path(&state)?;
    let conn = storage::open_profile_db(&vault)?;
    let folder = storage::mount_folder(&conn, &abs_path, label)?;
    widgets::broadcast_data_change(&app, "files");
    Ok(folder)
}

#[tauri::command]
fn unmount_folder(app: AppHandle, state: State<AppState>, id: String) -> Result<(), String> {
    let vault = active_vault_path(&state)?;
    let conn = storage::open_profile_db(&vault)?;
    storage::unmount_folder(&conn, &id)?;
    widgets::broadcast_data_change(&app, "files");
    Ok(())
}

fn collect_allowed_roots_and_files(
    state: &State<AppState>,
) -> Result<(Vec<PathBuf>, Vec<PathBuf>), String> {
    let (mut allowed_roots, active_vault) = {
        let guard = state.profiles.lock().map_err(|_| "Profile lock poisoned")?;
        let roots: Vec<PathBuf> = guard
            .profiles
            .iter()
            .map(|p| PathBuf::from(&p.vault_path))
            .collect();
        let active = PathBuf::from(storage::get_active_profile(&guard)?.vault_path);
        (roots, active)
    };
    let conn = storage::open_profile_db(&active_vault)?;
    for mounted in storage::list_mounted_folders(&conn)? {
        allowed_roots.push(PathBuf::from(mounted.abs_path));
    }
    let allowed_files: Vec<PathBuf> = storage::list_opened_files(&conn)?
        .into_iter()
        .map(|f| PathBuf::from(f.path))
        .collect();
    Ok((allowed_roots, allowed_files))
}

#[tauri::command]
async fn list_directory(dir_path: String) -> Result<Vec<FsEntry>, String> {
    tauri::async_runtime::spawn_blocking(move || files_explorer::list_directory(&dir_path))
        .await
        .map_err(|e| format!("Directory worker failed: {}", e))?
}

#[tauri::command]
async fn search_directory_recursive(
    root_dir: String,
    query: String,
    max_results: Option<usize>,
) -> Result<Vec<FsEntry>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        files_explorer::search_directory_recursive(&root_dir, &query, max_results)
    })
    .await
    .map_err(|e| format!("Search worker failed: {}", e))?
}

#[tauri::command]
async fn read_external_text_file(file_path: String) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || files_explorer::read_text_file(&file_path))
        .await
        .map_err(|e| format!("Text reader worker failed: {}", e))?
}

#[tauri::command]
async fn read_text_file_smart(file_path: String) -> Result<TextPreviewResult, String> {
    tauri::async_runtime::spawn_blocking(move || files_explorer::read_text_file_smart(&file_path))
        .await
        .map_err(|e| format!("Smart text reader worker failed: {}", e))?
}

#[tauri::command]
fn write_external_text_file(
    state: State<AppState>,
    file_path: String,
    content: String,
) -> Result<(), String> {
    let (allowed_roots, allowed_files) = collect_allowed_roots_and_files(&state)?;
    files_explorer::write_text_file(&file_path, &content, &allowed_roots, &allowed_files)
}

#[tauri::command]
async fn read_file_data_url(file_path: String) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || files_explorer::read_file_data_url(&file_path))
        .await
        .map_err(|e| format!("Media reader worker failed: {}", e))?
}

#[tauri::command]
async fn list_zip_entries(
    zip_path: String,
    inner_prefix: String,
) -> Result<Vec<ZipEntryItem>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        files_explorer::list_zip_entries(&zip_path, &inner_prefix)
    })
    .await
    .map_err(|e| format!("ZIP listing worker failed: {}", e))?
}

#[tauri::command]
async fn read_zip_entry_text(
    zip_path: String,
    inner_path: String,
) -> Result<TextPreviewResult, String> {
    tauri::async_runtime::spawn_blocking(move || {
        files_explorer::read_zip_entry_text(&zip_path, &inner_path)
    })
    .await
    .map_err(|e| format!("ZIP text worker failed: {}", e))?
}

#[tauri::command]
async fn read_zip_entry_data_url(zip_path: String, inner_path: String) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        files_explorer::read_zip_entry_data_url(&zip_path, &inner_path)
    })
    .await
    .map_err(|e| format!("ZIP media worker failed: {}", e))?
}

#[tauri::command]
async fn extract_zip_archive(
    state: State<'_, AppState>,
    zip_path: String,
    dest_dir: Option<String>,
) -> Result<String, String> {
    let (allowed_roots, _) = collect_allowed_roots_and_files(&state)?;
    tauri::async_runtime::spawn_blocking(move || {
        files_explorer::extract_zip_archive(&zip_path, dest_dir.as_deref(), &allowed_roots)
    })
    .await
    .map_err(|e| format!("ZIP extraction worker failed: {}", e))?
}

#[tauri::command]
async fn create_folder_in_dir(
    state: State<'_, AppState>,
    parent_dir: String,
    folder_name: String,
) -> Result<FsEntry, String> {
    let (allowed_roots, _) = collect_allowed_roots_and_files(&state)?;
    tauri::async_runtime::spawn_blocking(move || {
        files_explorer::create_folder_in_dir(&parent_dir, &folder_name, &allowed_roots)
    })
    .await
    .map_err(|e| format!("Create folder worker failed: {}", e))?
}

#[tauri::command]
async fn rename_entry_safe(
    state: State<'_, AppState>,
    target_path: String,
    new_name: String,
) -> Result<FsEntry, String> {
    let (allowed_roots, _) = collect_allowed_roots_and_files(&state)?;
    tauri::async_runtime::spawn_blocking(move || {
        files_explorer::rename_entry_safe(&target_path, &new_name, &allowed_roots)
    })
    .await
    .map_err(|e| format!("Rename worker failed: {}", e))?
}

#[tauri::command]
async fn duplicate_entry_safe(
    state: State<'_, AppState>,
    target_path: String,
) -> Result<FsEntry, String> {
    let (allowed_roots, _) = collect_allowed_roots_and_files(&state)?;
    tauri::async_runtime::spawn_blocking(move || {
        files_explorer::duplicate_entry_safe(&target_path, &allowed_roots)
    })
    .await
    .map_err(|e| format!("Duplicate worker failed: {}", e))?
}

#[tauri::command]
async fn transfer_entry_safe(
    state: State<'_, AppState>,
    source_path: String,
    dest_dir: String,
    move_item: bool,
) -> Result<FsEntry, String> {
    let (allowed_roots, _) = collect_allowed_roots_and_files(&state)?;
    tauri::async_runtime::spawn_blocking(move || {
        files_explorer::transfer_entry_safe(&source_path, &dest_dir, move_item, &allowed_roots)
    })
    .await
    .map_err(|e| format!("Transfer worker failed: {}", e))?
}

#[tauri::command]
async fn scan_folder_disk_usage(dir_path: String) -> Result<DiskUsageReport, String> {
    tauri::async_runtime::spawn_blocking(move || files_explorer::scan_folder_disk_usage(&dir_path))
        .await
        .map_err(|e| format!("Disk usage worker failed: {}", e))?
}

#[tauri::command]
fn import_text_file_as_note(
    app: AppHandle,
    state: State<AppState>,
    file_path: String,
) -> Result<NoteItem, String> {
    let preview = files_explorer::read_text_file_smart(&file_path)?;
    let path = std::path::Path::new(&file_path);
    let title = path
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("Imported note")
        .to_string();
    let ext = path
        .extension()
        .and_then(|e| e.to_str())
        .map(|e| e.to_ascii_lowercase())
        .unwrap_or_else(|| "md".to_string());
    let note_ext = if ext == "txt" { "txt" } else { "md" };
    let vault = active_vault_path(&state)?;
    let conn = storage::open_profile_db(&vault)?;
    let note = storage::create_note(
        &conn,
        &vault,
        CreateNoteInput {
            title,
            content: Some(preview.text),
            extension: Some(note_ext.to_string()),
            color: Some("default".to_string()),
            folder: Some("Imports".to_string()),
            pinned: Some(false),
            is_sticky: Some(false),
        },
    )?;
    widgets::broadcast_data_change(&app, "notes");
    Ok(note)
}

#[tauri::command]
fn list_subtasks(state: State<AppState>, task_id: String) -> Result<Vec<Subtask>, String> {
    let vault = active_vault_path(&state)?;
    let conn = storage::open_profile_db(&vault)?;
    storage::list_subtasks(&conn, &task_id)
}

#[tauri::command]
fn create_subtask(
    app: AppHandle,
    state: State<AppState>,
    task_id: String,
    title: String,
) -> Result<Subtask, String> {
    let vault = active_vault_path(&state)?;
    let conn = storage::open_profile_db(&vault)?;
    let item = storage::create_subtask(&conn, &task_id, &title)?;
    widgets::broadcast_data_change(&app, "tasks");
    Ok(item)
}

#[tauri::command]
fn toggle_subtask(
    app: AppHandle,
    state: State<AppState>,
    id: String,
    completed: bool,
) -> Result<(), String> {
    let vault = active_vault_path(&state)?;
    let conn = storage::open_profile_db(&vault)?;
    storage::toggle_subtask(&conn, &id, completed)?;
    widgets::broadcast_data_change(&app, "tasks");
    Ok(())
}

#[tauri::command]
fn delete_subtask(app: AppHandle, state: State<AppState>, id: String) -> Result<(), String> {
    let vault = active_vault_path(&state)?;
    let conn = storage::open_profile_db(&vault)?;
    storage::delete_subtask(&conn, &id)?;
    widgets::broadcast_data_change(&app, "tasks");
    Ok(())
}

#[tauri::command]
fn list_opened_files(state: State<AppState>) -> Result<Vec<OpenedFile>, String> {
    let vault = active_vault_path(&state)?;
    let conn = storage::open_profile_db(&vault)?;
    storage::list_opened_files(&conn)
}

#[tauri::command]
fn record_opened_file(
    app: AppHandle,
    state: State<AppState>,
    path: String,
    name: String,
    kind: String,
) -> Result<OpenedFile, String> {
    let vault = active_vault_path(&state)?;
    let conn = storage::open_profile_db(&vault)?;
    let item = storage::record_opened_file(&conn, &path, &name, &kind)?;
    widgets::broadcast_data_change(&app, "files");
    Ok(item)
}

#[tauri::command]
fn remove_opened_file(app: AppHandle, state: State<AppState>, path: String) -> Result<(), String> {
    let vault = active_vault_path(&state)?;
    let conn = storage::open_profile_db(&vault)?;
    storage::remove_opened_file(&conn, &path)?;
    widgets::broadcast_data_change(&app, "files");
    Ok(())
}

// ---------------------------------------------------------------------------
// Floating Widgets & Sticky Note Window Commands
// ---------------------------------------------------------------------------

#[tauri::command]
async fn open_sticky_note(
    app: AppHandle,
    state: State<'_, AppState>,
    note_id: Option<String>,
) -> Result<NoteItem, String> {
    let vault = active_vault_path(&state)?;
    let (note, saved) = {
        let conn = storage::open_profile_db(&vault)?;
        let note = match note_id {
            Some(id) => storage::get_note(&conn, &id)?,
            None => storage::create_note(
                &conn,
                &vault,
                CreateNoteInput {
                    title: "Quick Note".to_string(),
                    content: Some(String::new()),
                    extension: Some("txt".to_string()),
                    color: Some("amber".to_string()),
                    folder: Some(String::new()),
                    pinned: Some(false),
                    is_sticky: Some(true),
                },
            )?,
        };
        let saved = storage::get_sticky_state(&conn, &note.id)?;
        (note, saved)
    };

    let app_for_win = app.clone();
    let note_id_for_win = note.id.clone();
    tauri::async_runtime::spawn_blocking(move || {
        widgets::open_sticky_window(&app_for_win, &note_id_for_win, saved)
    })
    .await
    .map_err(|e| format!("Failed spawning sticky window: {}", e))??;

    widgets::broadcast_data_change(&app, "notes");
    Ok(note)
}

#[tauri::command]
fn save_sticky_window_state(
    state: State<AppState>,
    sticky_state: StickyWindowState,
) -> Result<(), String> {
    let vault = active_vault_path(&state)?;
    let conn = storage::open_profile_db(&vault)?;
    storage::upsert_sticky_state(&conn, &sticky_state)
}

#[tauri::command]
async fn toggle_widget(app: AppHandle, kind: String) -> Result<bool, String> {
    tauri::async_runtime::spawn_blocking(move || widgets::toggle_desktop_widget(&app, &kind))
        .await
        .map_err(|e| format!("Failed spawning widget window: {}", e))?
}

#[tauri::command]
fn close_all_floating_windows(app: AppHandle) -> usize {
    widgets::close_all_floating_windows(&app)
}

#[tauri::command]
fn set_window_pin(app: AppHandle, label: String, always_on_top: bool) -> Result<(), String> {
    widgets::set_window_always_on_top(&app, &label, always_on_top)
}

#[tauri::command]
fn set_sticky_layout_mode(
    window: tauri::WebviewWindow,
    mode: String,
    restore: Option<widgets::StickyRect>,
) -> Result<widgets::StickyRect, String> {
    widgets::apply_sticky_layout(&window, &mode, restore)
}

#[tauri::command]
fn toggle_all_stickies(app: AppHandle) -> bool {
    widgets::toggle_all_stickies(&app)
}

#[tauri::command]
fn open_note_in_main(app: AppHandle, note_id: String) {
    widgets::focus_note_in_main_window(&app, &note_id);
}

#[tauri::command]
async fn toggle_quick_capture(app: AppHandle) -> Result<bool, String> {
    tauri::async_runtime::spawn_blocking(move || widgets::toggle_quick_capture_window(&app))
        .await
        .map_err(|e| format!("Failed toggling Quick Capture: {}", e))?
}

#[tauri::command]
fn hide_quick_capture(app: AppHandle) {
    if let Some(win) = app.get_webview_window("widget-capture") {
        let _ = win.hide();
    }
}

#[tauri::command]
fn launch_focus_in_main(app: AppHandle, minutes: i64) {
    widgets::launch_focus_in_main_window(&app, minutes.clamp(5, 90));
}

#[tauri::command]
fn navigate_in_main(app: AppHandle, section: String) {
    widgets::navigate_in_main_window(&app, &section);
}

#[tauri::command]
async fn create_quick_sticky(
    app: AppHandle,
    state: State<'_, AppState>,
    title: String,
    content: String,
) -> Result<NoteItem, String> {
    let vault = active_vault_path(&state)?;
    let note = {
        let conn = storage::open_profile_db(&vault)?;
        storage::create_note(
            &conn,
            &vault,
            CreateNoteInput {
                title: if title.trim().is_empty() {
                    "Quick Note".to_string()
                } else {
                    title.trim().to_string()
                },
                content: Some(content),
                extension: Some("txt".to_string()),
                color: Some("amber".to_string()),
                folder: Some(String::new()),
                pinned: Some(false),
                is_sticky: Some(true),
            },
        )?
    };
    let app_for_win = app.clone();
    let note_id = note.id.clone();
    tauri::async_runtime::spawn_blocking(move || widgets::open_sticky_window(&app_for_win, &note_id, None))
        .await
        .map_err(|e| format!("Failed opening quick sticky: {}", e))??;
    widgets::broadcast_data_change(&app, "notes");
    Ok(note)
}

#[tauri::command]
fn append_to_daily_note(
    app: AppHandle,
    state: State<AppState>,
    text: String,
) -> Result<NoteItem, String> {
    let trimmed = text.trim();
    if trimmed.is_empty() {
        return Err("Capture text cannot be empty".to_string());
    }
    let vault = active_vault_path(&state)?;
    let conn = storage::open_profile_db(&vault)?;
    let now_local = chrono::Local::now();
    let today = now_local.format("%Y-%m-%d").to_string();
    let long_date = now_local.format("%A, %B %d, %Y").to_string();
    let stamp = now_local.format("%H:%M").to_string();
    let line = format!("- **{}** {}", stamp, trimmed);

    let existing = storage::list_notes(&conn, &vault)?
        .into_iter()
        .find(|n| n.title.trim() == today);

    let note = if let Some(found) = existing {
        let next_content = if found.content.trim().is_empty() {
            line
        } else {
            format!("{}\n{}\n", found.content.trim_end(), line)
        };
        storage::update_note(
            &conn,
            UpdateNoteInput {
                id: found.id,
                title: None,
                content: Some(next_content),
                color: None,
                folder: None,
                pinned: None,
                is_sticky: None,
            },
        )?
    } else {
        let initial = format!(
            "# {}\n\n#daily\n\n## Notes & Scratchpad\n{}\n",
            long_date, line
        );
        storage::create_note(
            &conn,
            &vault,
            CreateNoteInput {
                title: today,
                content: Some(initial),
                extension: Some("md".to_string()),
                color: Some("default".to_string()),
                folder: Some("Daily".to_string()),
                pinned: Some(false),
                is_sticky: Some(false),
            },
        )?
    };
    widgets::broadcast_data_change(&app, "notes");
    Ok(note)
}

// ---------------------------------------------------------------------------
// Explicit Phour Web Cloud Sync Commands
// ---------------------------------------------------------------------------

#[tauri::command]
fn has_sync_token() -> Result<bool, String> {
    Ok(sync::load_sync_token()?.is_some())
}

#[tauri::command]
fn save_sync_token(app: AppHandle, token: String) -> Result<(), String> {
    sync::save_sync_token(&token)?;
    widgets::broadcast_data_change(&app, "sync");
    Ok(())
}

#[tauri::command]
fn clear_sync_token(app: AppHandle) -> Result<(), String> {
    sync::clear_sync_token()?;
    widgets::broadcast_data_change(&app, "sync");
    Ok(())
}

#[tauri::command]
fn get_sync_link(state: State<AppState>) -> Result<Option<SyncLink>, String> {
    let vault = active_vault_path(&state)?;
    let profile_id = active_profile_id(&state)?;
    let conn = storage::open_profile_db(&vault)?;
    storage::get_sync_link(&conn, &profile_id)
}

#[tauri::command]
fn set_sync_link(
    app: AppHandle,
    state: State<AppState>,
    remote_workspace_id: String,
    remote_workspace_name: String,
) -> Result<SyncLink, String> {
    let vault = active_vault_path(&state)?;
    let profile_id = active_profile_id(&state)?;
    let conn = storage::open_profile_db(&vault)?;
    let link = SyncLink {
        profile_id,
        remote_workspace_id,
        remote_workspace_name,
        last_synced_at: None,
    };
    storage::save_sync_link(&conn, &link)?;
    widgets::broadcast_data_change(&app, "sync");
    Ok(link)
}

#[tauri::command]
async fn fetch_remote_workspaces(state: State<'_, AppState>) -> Result<Vec<RemoteWorkspace>, String> {
    let base_url = {
        let guard = state.settings.lock().map_err(|_| "Lock error")?;
        guard.sync_base_url.clone()
    };
    sync::fetch_remote_workspaces(&base_url).await
}

#[tauri::command]
async fn preview_sync_diff(state: State<'_, AppState>) -> Result<SyncDiffSummary, String> {
    let (base_url, profile_id, vault_path) = {
        let s = state.settings.lock().map_err(|_| "Lock error")?;
        let p = state.profiles.lock().map_err(|_| "Lock error")?;
        let active = storage::get_active_profile(&p)?;
        (s.sync_base_url.clone(), active.id, PathBuf::from(active.vault_path))
    };
    let link = {
        let conn = storage::open_profile_db(&vault_path)?;
        storage::get_sync_link(&conn, &profile_id)?
    }
    .ok_or_else(|| "Link this local profile to a Phour Web workspace first.".to_string())?;

    sync::preview_sync_diff(
        &base_url,
        &link.remote_workspace_id,
        &vault_path,
        link.last_synced_at,
    )
    .await
}

#[tauri::command]
async fn execute_sync(
    app: AppHandle,
    state: State<'_, AppState>,
    mode: String,
) -> Result<sync::SyncExecutionResult, String> {
    let (base_url, profile_id, vault_path) = {
        let s = state.settings.lock().map_err(|_| "Lock error")?;
        let p = state.profiles.lock().map_err(|_| "Lock error")?;
        let active = storage::get_active_profile(&p)?;
        (s.sync_base_url.clone(), active.id, PathBuf::from(active.vault_path))
    };
    let link = {
        let conn = storage::open_profile_db(&vault_path)?;
        storage::get_sync_link(&conn, &profile_id)?
    }
    .ok_or_else(|| "Link this local profile to a Phour Web workspace first.".to_string())?;

    let result = sync::execute_sync(
        &base_url,
        &link.remote_workspace_id,
        &profile_id,
        &vault_path,
        &mode,
    )
    .await?;
    widgets::broadcast_data_change(&app, "sync");
    Ok(result)
}

#[tauri::command]
async fn export_vault_backup_zip(
    state: State<'_, AppState>,
    destination_path: String,
) -> Result<VaultBackupResult, String> {
    let vault = active_vault_path(&state)?;
    let dest = PathBuf::from(destination_path);
    tauri::async_runtime::spawn_blocking(move || storage::export_vault_backup_zip(&vault, &dest))
        .await
        .map_err(|e| format!("Backup task failed: {}", e))?
}

#[tauri::command]
async fn restore_vault_backup_zip(
    app: AppHandle,
    state: State<'_, AppState>,
    watcher: State<'_, watcher::VaultWatcher>,
    zip_path: String,
    workspace_name: Option<String>,
) -> Result<Profile, String> {
    let mut guard = state.profiles.lock().map_err(|_| "Lock error")?;
    let profile = storage::restore_vault_backup_zip(
        &mut guard,
        Path::new(&zip_path),
        workspace_name,
    )?;
    let new_vault = PathBuf::from(&profile.vault_path);
    let _ = watcher.watch_vault(app.clone(), &new_vault);
    widgets::broadcast_data_change(&app, "all");
    Ok(profile)
}

#[tauri::command]
fn list_css_snippets(state: State<'_, AppState>) -> Result<Vec<CssSnippet>, String> {
    let vault = active_vault_path(&state)?;
    storage::list_css_snippets(&vault)
}

#[tauri::command]
fn open_snippets_folder(state: State<'_, AppState>) -> Result<String, String> {
    let vault = active_vault_path(&state)?;
    let dir = storage::ensure_snippets_dir(&vault)?;
    let path_str = dir.to_string_lossy().to_string();
    #[cfg(target_os = "windows")]
    {
        let _ = std::process::Command::new("explorer").arg(&path_str).spawn();
    }
    Ok(path_str)
}

// ---------------------------------------------------------------------------
// App Entrypoint: Tray, Deep Link, Global Hotkey, Close-to-Tray
// ---------------------------------------------------------------------------

pub fn run() {
    diagnostics::log_event("INFO", "startup", "Phour Desktop starting");
    let profiles = storage::load_or_init_profiles().expect("Failed initializing Phour profiles");
    let settings = storage::load_settings();

    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_deep_link::init())
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .manage(AppState {
            profiles: Mutex::new(profiles),
            settings: Mutex::new(settings),
        })
        .manage(watcher::VaultWatcher::default())
        .setup(|app| {
            // 0. Live Vault File Watcher
            if let Ok(guard) = app.state::<AppState>().profiles.lock() {
                if let Ok(active) = storage::get_active_profile(&guard) {
                    let vault_path = PathBuf::from(active.vault_path);
                    let _ = app
                        .state::<watcher::VaultWatcher>()
                        .watch_vault(app.handle().clone(), &vault_path);
                }
            }

            // 1. System Tray
            let show_item = MenuItem::with_id(app, "show", "Open Phour", true, None::<&str>)?;
            let capture_item = MenuItem::with_id(app, "quick_capture", "Quick Capture (Alt+Space)", true, None::<&str>)?;
            let sticky_item = MenuItem::with_id(app, "new_sticky", "New Sticky Note (Ctrl+Alt+N)", true, None::<&str>)?;
            let toggle_stickies_item = MenuItem::with_id(app, "toggle_stickies", "Show / Hide All Stickies (Ctrl+Alt+H)", true, None::<&str>)?;
            let todo_item = MenuItem::with_id(app, "toggle_todo", "Toggle Today Widget", true, None::<&str>)?;
            let habits_item = MenuItem::with_id(app, "toggle_habits", "Toggle Habits Widget", true, None::<&str>)?;
            let focus_item = MenuItem::with_id(app, "toggle_focus", "Toggle Focus Timer Widget", true, None::<&str>)?;
            let close_all_item = MenuItem::with_id(app, "close_floating", "Close All Stickies & Widgets", true, None::<&str>)?;
            let quit_item = MenuItem::with_id(app, "quit", "Quit Phour", true, None::<&str>)?;
            let menu = Menu::with_items(
                app,
                &[&show_item, &capture_item, &sticky_item, &toggle_stickies_item, &todo_item, &habits_item, &focus_item, &close_all_item, &quit_item],
            )?;

            let mut tray_builder = TrayIconBuilder::new()
                .menu(&menu)
                .tooltip("Phour — Local-First Workspace")
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "show" => {
                        if let Some(win) = app.get_webview_window("main") {
                            let _ = win.show();
                            let _ = win.unminimize();
                            let _ = win.set_focus();
                        }
                    }
                    "quick_capture" => {
                        let app_c = app.clone();
                        std::thread::spawn(move || {
                            let _ = widgets::toggle_quick_capture_window(&app_c);
                        });
                    }
                    "new_sticky" => {
                        let app_c = app.clone();
                        std::thread::spawn(move || {
                            let _ = spawn_quick_sticky(&app_c);
                        });
                    }
                    "toggle_stickies" => {
                        let _ = widgets::toggle_all_stickies(app);
                    }
                    "toggle_todo" => {
                        let app_c = app.clone();
                        std::thread::spawn(move || {
                            let _ = widgets::toggle_desktop_widget(&app_c, "todo");
                        });
                    }
                    "toggle_habits" => {
                        let app_c = app.clone();
                        std::thread::spawn(move || {
                            let _ = widgets::toggle_desktop_widget(&app_c, "habits");
                        });
                    }
                    "toggle_focus" => {
                        let app_c = app.clone();
                        std::thread::spawn(move || {
                            let _ = widgets::toggle_desktop_widget(&app_c, "focus");
                        });
                    }
                    "close_floating" => {
                        let _ = widgets::close_all_floating_windows(app);
                    }
                    "quit" => {
                        app.exit(0);
                    }
                    _ => {}
                })
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = event
                    {
                        let app = tray.app_handle();
                        if let Some(win) = app.get_webview_window("main") {
                            let _ = win.show();
                            let _ = win.unminimize();
                            let _ = win.set_focus();
                        }
                    }
                });

            if let Some(icon) = app.default_window_icon() {
                tray_builder = tray_builder.icon(icon.clone());
            }
            let _ = tray_builder.build(app)?;

            // 2. Global Shortcuts:
            //    Ctrl+Alt+N -> New Sticky Note
            //    Ctrl+Alt+H -> Show / Hide All Stickies instantly
            let shortcut_new = Shortcut::new(Some(Modifiers::CONTROL | Modifiers::ALT), Code::KeyN);
            let app_for_shortcut = app.handle().clone();
            let _ = app.global_shortcut().on_shortcut(shortcut_new, move |_app, _s, event| {
                if event.state() == ShortcutState::Pressed {
                    let app_c = app_for_shortcut.clone();
                    std::thread::spawn(move || {
                        let _ = spawn_quick_sticky(&app_c);
                    });
                }
            });

            let shortcut_hide = Shortcut::new(Some(Modifiers::CONTROL | Modifiers::ALT), Code::KeyH);
            let app_for_hide = app.handle().clone();
            let _ = app.global_shortcut().on_shortcut(shortcut_hide, move |_app, _s, event| {
                if event.state() == ShortcutState::Pressed {
                    let _ = widgets::toggle_all_stickies(&app_for_hide);
                }
            });

            //    Alt+Space & Ctrl+Shift+Space -> Raycast-style Global Quick Capture
            for capture_shortcut in [
                Shortcut::new(Some(Modifiers::ALT), Code::Space),
                Shortcut::new(Some(Modifiers::CONTROL | Modifiers::SHIFT), Code::Space),
            ] {
                let app_for_cap = app.handle().clone();
                let _ = app.global_shortcut().on_shortcut(capture_shortcut, move |_app, _s, event| {
                    if event.state() == ShortcutState::Pressed {
                        let app_c = app_for_cap.clone();
                        std::thread::spawn(move || {
                            let _ = widgets::toggle_quick_capture_window(&app_c);
                        });
                    }
                });
            }

            // 3. Deep Link: phour://auth?token=...
            let app_for_deep = app.handle().clone();
            app.deep_link().on_open_url(move |event| {
                for url in event.urls() {
                    if url.scheme() == "phour" && url.host_str() == Some("auth") {
                        for (k, v) in url.query_pairs() {
                            if k == "token" && !v.trim().is_empty() && sync::save_sync_token(&v).is_ok() {
                                let _ = app_for_deep.emit("phour://sync-connected", true);
                                if let Some(win) = app_for_deep.get_webview_window("main") {
                                    let _ = win.show();
                                    let _ = win.set_focus();
                                }
                            }
                        }
                    }
                }
            });

            Ok(())
        })
        .on_window_event(|window, event| {
            if window.label() == "main" {
                if let WindowEvent::CloseRequested { api, .. } = event {
                    let close_to_tray = window
                        .app_handle()
                        .state::<AppState>()
                        .settings
                        .lock()
                        .map(|s| s.close_to_tray)
                        .unwrap_or(true);
                    if close_to_tray {
                        api.prevent_close();
                        let _ = window.hide();
                    }
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            get_profiles_state,
            switch_profile,
            create_profile,
            rename_profile,
            remove_profile,
            update_profile_cover,
            update_profile_icon,
            list_canvas_cards,
            create_canvas_card,
            update_canvas_card,
            delete_canvas_card,
            list_canvas_edges,
            create_canvas_edge,
            update_canvas_edge,
            delete_canvas_edge,
            get_mcp_server_info,
            get_diagnostics_info,
            save_note_asset,
            read_note_asset,
            import_markdown_vault,
            save_ai_api_key,
            has_ai_api_key,
            clear_ai_api_key,
            list_ollama_models,
            run_ai_copilot,
            start_lan_sync_server,
            stop_lan_sync_server,
            get_lan_sync_status,
            list_trashed_notes,
            restore_trashed_note,
            export_workspace_backup_zip,
            export_workspace_markdown,
            close_current_window,
            get_app_settings,
            update_app_settings,
            list_tasks,
            create_task,
            update_task,
            delete_task,
            list_habits,
            create_habit,
            toggle_habit_date,
            delete_habit,
            list_focus_sessions,
            create_focus_session,
            list_notes,
            get_note,
            create_note,
            update_note,
            delete_note,
            read_docx,
            import_docx_as_note,
            list_mounted_folders,
            mount_folder,
            unmount_folder,
            list_directory,
            search_directory_recursive,
            read_external_text_file,
            read_text_file_smart,
            write_external_text_file,
            read_file_data_url,
            list_zip_entries,
            read_zip_entry_text,
            read_zip_entry_data_url,
            extract_zip_archive,
            create_folder_in_dir,
            rename_entry_safe,
            duplicate_entry_safe,
            transfer_entry_safe,
            scan_folder_disk_usage,
            import_text_file_as_note,
            list_subtasks,
            create_subtask,
            toggle_subtask,
            delete_subtask,
            list_opened_files,
            record_opened_file,
            remove_opened_file,
            open_sticky_note,
            save_sticky_window_state,
            toggle_widget,
            close_all_floating_windows,
            set_window_pin,
            set_sticky_layout_mode,
            toggle_all_stickies,
            open_note_in_main,
            toggle_quick_capture,
            hide_quick_capture,
            launch_focus_in_main,
            navigate_in_main,
            create_quick_sticky,
            append_to_daily_note,
            has_sync_token,
            save_sync_token,
            clear_sync_token,
            get_sync_link,
            set_sync_link,
            fetch_remote_workspaces,
            preview_sync_diff,
            execute_sync,
            export_vault_backup_zip,
            restore_vault_backup_zip,
            list_css_snippets,
            open_snippets_folder
        ])
        .run(tauri::generate_context!())
        .expect("error while running Phour");
}

fn spawn_quick_sticky(app: &AppHandle) -> Result<(), String> {
    let state = app.state::<AppState>();
    let vault = {
        let guard = state.profiles.lock().map_err(|_| "Lock error")?;
        PathBuf::from(storage::get_active_profile(&guard)?.vault_path)
    };
    let conn = storage::open_profile_db(&vault)?;
    let note = storage::create_note(
        &conn,
        &vault,
        CreateNoteInput {
            title: "Quick Note".to_string(),
            content: Some(String::new()),
            extension: Some("txt".to_string()),
            color: Some("amber".to_string()),
            folder: Some(String::new()),
            pinned: Some(false),
            is_sticky: Some(true),
        },
    )?;
    widgets::open_sticky_window(app, &note.id, None)?;
    widgets::broadcast_data_change(app, "notes");
    Ok(())
}
