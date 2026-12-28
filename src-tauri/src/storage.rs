use crate::models::{
    AppSettings, CanvasCard, CanvasEdge, CreateCanvasCardInput, CreateCanvasEdgeInput,
    CreateFocusSessionInput, CreateHabitInput, CreateNoteInput, CreateTaskInput, FocusSession,
    Habit, MountedFolder, NoteItem, OpenedFile, Profile, ProfilesState, StickyWindowState, Subtask,
    SyncLink, Task, TrashedNote, UpdateCanvasCardInput, UpdateCanvasEdgeInput, UpdateNoteInput,
    UpdateTaskInput, VaultBackupResult, VaultImportSummary, CssSnippet,
};
use chrono::{Local, NaiveDate, Utc};
use directories::UserDirs;
use rusqlite::{params, Connection, OptionalExtension};
use std::collections::HashSet;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, OnceLock};
use uuid::Uuid;

static MIGRATED_DBS: OnceLock<Mutex<HashSet<PathBuf>>> = OnceLock::new();

pub fn now_iso() -> String {
    Utc::now().to_rfc3339()
}

pub fn default_phour_root() -> PathBuf {
    if let Some(dirs) = UserDirs::new() {
        if let Some(docs) = dirs.document_dir() {
            return docs.join("Phour");
        }
        return dirs.home_dir().join("Phour");
    }
    PathBuf::from("Phour")
}

fn registry_path() -> PathBuf {
    default_phour_root().join("profiles.json")
}

fn settings_path() -> PathBuf {
    default_phour_root().join("settings.json")
}

pub fn load_or_init_profiles() -> Result<ProfilesState, String> {
    let root = default_phour_root();
    fs::create_dir_all(&root).map_err(|e| format!("Failed creating Phour root folder: {}", e))?;

    let reg_path = registry_path();
    if reg_path.exists() {
        let raw = fs::read_to_string(&reg_path)
            .map_err(|e| format!("Failed reading profiles.json: {}", e))?;
        if let Ok(state) = serde_json::from_str::<ProfilesState>(&raw) {
            if !state.profiles.is_empty() {
                for profile in &state.profiles {
                    let _ = ensure_profile_layout(Path::new(&profile.vault_path));
                }
                return Ok(state);
            }
        }
    }

    let personal_dir = root.join("Personal");
    ensure_profile_layout(&personal_dir)?;

    let profile = Profile {
        id: Uuid::new_v4().to_string(),
        name: "Personal".to_string(),
        vault_path: personal_dir.to_string_lossy().to_string(),
        accent_id: "violet".to_string(),
        cover_preset: None,
        cover_color: None,
        cover_image_path: None,
        icon_preset: None,
        created_at: now_iso(),
    };

    let state = ProfilesState {
        active_profile_id: profile.id.clone(),
        profiles: vec![profile],
    };
    save_profiles_state(&state)?;

    // Seed one friendly starter welcome note so the vault immediately feels alive
    let conn = open_profile_db(Path::new(&state.profiles[0].vault_path))?;
    seed_starter_vault(&conn, Path::new(&state.profiles[0].vault_path))?;

    Ok(state)
}

pub fn save_profiles_state(state: &ProfilesState) -> Result<(), String> {
    let root = default_phour_root();
    fs::create_dir_all(&root).map_err(|e| e.to_string())?;
    let json = serde_json::to_string_pretty(state).map_err(|e| e.to_string())?;
    fs::write(registry_path(), json).map_err(|e| e.to_string())
}

pub fn load_settings() -> AppSettings {
    let path = settings_path();
    if let Ok(raw) = fs::read_to_string(path) {
        if let Ok(settings) = serde_json::from_str::<AppSettings>(&raw) {
            return settings;
        }
    }
    AppSettings::default()
}

pub fn save_settings(settings: &AppSettings) -> Result<(), String> {
    let root = default_phour_root();
    fs::create_dir_all(&root).map_err(|e| e.to_string())?;
    let json = serde_json::to_string_pretty(settings).map_err(|e| e.to_string())?;
    fs::write(settings_path(), json).map_err(|e| e.to_string())
}

pub fn ensure_profile_layout(vault_path: &Path) -> Result<(), String> {
    fs::create_dir_all(vault_path.join("notes"))
        .map_err(|e| format!("Failed creating notes folder: {}", e))?;
    fs::create_dir_all(vault_path.join("stickies"))
        .map_err(|e| format!("Failed creating stickies folder: {}", e))?;
    fs::create_dir_all(vault_path.join(".phour"))
        .map_err(|e| format!("Failed creating .phour folder: {}", e))?;
    let _ = open_profile_db(vault_path)?;
    Ok(())
}

pub fn open_profile_db(vault_path: &Path) -> Result<Connection, String> {
    let meta_dir = vault_path.join(".phour");
    fs::create_dir_all(&meta_dir).map_err(|e| format!("Failed creating .phour folder: {}", e))?;
    let db_path = meta_dir.join("phour.db");
    let conn = Connection::open(&db_path).map_err(|e| format!("Failed opening SQLite DB: {}", e))?;
    conn.execute_batch(
        "
        PRAGMA journal_mode = WAL;
        PRAGMA synchronous = NORMAL;
        PRAGMA busy_timeout = 5000;
        PRAGMA temp_store = MEMORY;
        PRAGMA cache_size = -16000;
        PRAGMA foreign_keys = ON;
        ",
    )
    .map_err(|e| format!("Failed configuring SQLite pragmas: {}", e))?;

    let cache = MIGRATED_DBS.get_or_init(|| Mutex::new(HashSet::new()));
    let already_migrated = cache
        .lock()
        .map(|g| g.contains(&db_path))
        .unwrap_or(false);
    if already_migrated {
        return Ok(conn);
    }

    conn.execute_batch(
        "
        CREATE TABLE IF NOT EXISTS tasks (
            id TEXT PRIMARY KEY,
            remote_id TEXT,
            title TEXT NOT NULL,
            description TEXT,
            completed INTEGER NOT NULL DEFAULT 0,
            archived INTEGER NOT NULL DEFAULT 0,
            priority TEXT NOT NULL DEFAULT 'medium',
            due_date TEXT,
            due_time TEXT,
            tag_ids_json TEXT NOT NULL DEFAULT '[]',
            estimated_duration INTEGER,
            completed_at TEXT,
            notes TEXT,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL,
            deleted_at TEXT
        );

        CREATE TABLE IF NOT EXISTS habits (
            id TEXT PRIMARY KEY,
            remote_id TEXT,
            title TEXT NOT NULL,
            frequency TEXT NOT NULL DEFAULT 'daily',
            streak INTEGER NOT NULL DEFAULT 0,
            completed_dates_json TEXT NOT NULL DEFAULT '[]',
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL,
            deleted_at TEXT
        );

        CREATE TABLE IF NOT EXISTS focus_sessions (
            id TEXT PRIMARY KEY,
            remote_id TEXT,
            duration INTEGER NOT NULL,
            completed INTEGER NOT NULL DEFAULT 1,
            started_at TEXT NOT NULL,
            ended_at TEXT,
            updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS notes_index (
            id TEXT PRIMARY KEY,
            remote_id TEXT,
            title TEXT NOT NULL,
            file_name TEXT NOT NULL,
            file_path TEXT NOT NULL UNIQUE,
            extension TEXT NOT NULL DEFAULT 'md',
            color TEXT NOT NULL DEFAULT 'default',
            folder TEXT NOT NULL DEFAULT '',
            pinned INTEGER NOT NULL DEFAULT 0,
            is_sticky INTEGER NOT NULL DEFAULT 0,
            updated_at TEXT NOT NULL,
            deleted_at TEXT
        );

        CREATE TABLE IF NOT EXISTS subtasks (
            id TEXT PRIMARY KEY,
            task_id TEXT NOT NULL,
            title TEXT NOT NULL,
            completed INTEGER NOT NULL DEFAULT 0,
            sort_order INTEGER NOT NULL DEFAULT 0
        );

        CREATE TABLE IF NOT EXISTS opened_files (
            path TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            kind TEXT NOT NULL,
            last_opened_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS sticky_windows (
            note_id TEXT PRIMARY KEY,
            x REAL NOT NULL DEFAULT 120,
            y REAL NOT NULL DEFAULT 120,
            width REAL NOT NULL DEFAULT 300,
            height REAL NOT NULL DEFAULT 320,
            color TEXT NOT NULL DEFAULT 'amber',
            always_on_top INTEGER NOT NULL DEFAULT 1,
            is_open INTEGER NOT NULL DEFAULT 0
        );

        CREATE TABLE IF NOT EXISTS mounted_folders (
            id TEXT PRIMARY KEY,
            label TEXT NOT NULL,
            abs_path TEXT NOT NULL UNIQUE,
            pinned INTEGER NOT NULL DEFAULT 1,
            created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS sync_links (
            profile_id TEXT PRIMARY KEY,
            remote_workspace_id TEXT NOT NULL,
            remote_workspace_name TEXT NOT NULL,
            last_synced_at TEXT
        );

        CREATE TABLE IF NOT EXISTS canvas_cards (
            id TEXT PRIMARY KEY,
            kind TEXT NOT NULL DEFAULT 'card',
            title TEXT NOT NULL DEFAULT 'Untitled card',
            content TEXT NOT NULL DEFAULT '',
            color TEXT NOT NULL DEFAULT 'default',
            x REAL NOT NULL DEFAULT 80,
            y REAL NOT NULL DEFAULT 80,
            width REAL NOT NULL DEFAULT 260,
            height REAL NOT NULL DEFAULT 180,
            image_path TEXT,
            linked_note_id TEXT,
            updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS canvas_edges (
            id TEXT PRIMARY KEY,
            from_card_id TEXT NOT NULL,
            to_card_id TEXT NOT NULL,
            from_side TEXT NOT NULL DEFAULT 'right',
            to_side TEXT NOT NULL DEFAULT 'left',
            label TEXT NOT NULL DEFAULT '',
            color TEXT NOT NULL DEFAULT 'default',
            updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS sync_tombstones (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            entity_type TEXT NOT NULL,
            entity_id TEXT NOT NULL,
            remote_id TEXT,
            deleted_at TEXT NOT NULL
        );
        ",
    )
    .map_err(|e| format!("Failed migrating SQLite schema: {}", e))?;
    // Safe additive migrations for existing local databases
    let _ = conn.execute("ALTER TABLE notes_index ADD COLUMN folder TEXT NOT NULL DEFAULT ''", []);
    let _ = conn.execute("ALTER TABLE notes_index ADD COLUMN pinned INTEGER NOT NULL DEFAULT 0", []);
    let _ = conn.execute("ALTER TABLE canvas_cards ADD COLUMN image_path TEXT", []);
    let _ = conn.execute("ALTER TABLE canvas_cards ADD COLUMN kind TEXT NOT NULL DEFAULT 'card'", []);
    let _ = conn.execute("ALTER TABLE canvas_cards ADD COLUMN linked_note_id TEXT", []);
    let _ = conn.execute("ALTER TABLE tasks ADD COLUMN recurrence TEXT", []);
    let _ = conn.execute("ALTER TABLE tasks ADD COLUMN linked_note_id TEXT", []);
    let _ = conn.execute_batch(
        "
        CREATE INDEX IF NOT EXISTS idx_tasks_deleted_updated ON tasks(deleted_at, completed, updated_at);
        CREATE INDEX IF NOT EXISTS idx_notes_deleted_pinned ON notes_index(deleted_at, pinned, updated_at);
        CREATE INDEX IF NOT EXISTS idx_subtasks_task_order ON subtasks(task_id, sort_order);
        CREATE INDEX IF NOT EXISTS idx_canvas_edges_from ON canvas_edges(from_card_id);
        CREATE INDEX IF NOT EXISTS idx_canvas_edges_to ON canvas_edges(to_card_id);
        ",
    );
    if let Ok(mut guard) = cache.lock() {
        guard.insert(db_path);
    }
    Ok(conn)
}

fn seed_starter_vault(conn: &Connection, vault_path: &Path) -> Result<(), String> {
    let notes_count: i64 = conn
        .query_row("SELECT COUNT(*) FROM notes_index", [], |r| r.get(0))
        .unwrap_or(0);
    if notes_count > 0 {
        return Ok(());
    }

    let welcome_content = "# Welcome to Phour Desktop\n\nEverything here lives privately on your computer.\n\n- **Notes** are plain `.md` and `.txt` files inside your local vault folder.\n- **Tasks & Habits** run instantaneously from your local SQLite store (`phour.db`).\n- **Sticky Notes & Widgets** float directly on your Windows desktop (`Ctrl+Alt+N`).\n- **Files** lets you mount and browse real project folders on your PC.\n- **Optional Cloud Sync** in Settings connects to `phour.r4yv.tech` whenever you choose.\n";

    let _ = create_note(
        conn,
        vault_path,
        CreateNoteInput {
            title: "Welcome to Phour".to_string(),
            content: Some(welcome_content.to_string()),
            extension: Some("md".to_string()),
            color: Some("default".to_string()),
            folder: Some(String::new()),
            pinned: Some(true),
            is_sticky: Some(false),
        },
    );

    let today = Utc::now().format("%Y-%m-%d").to_string();
    let _ = create_task(
        conn,
        CreateTaskInput {
            title: "Pop out a sticky note with Ctrl+Alt+N".to_string(),
            description: Some("Try pinning a quick note or opening the Today widget.".to_string()),
            priority: Some("medium".to_string()),
            due_date: Some(today.clone()),
            due_time: None,
            tag_ids: Some(vec!["desktop".to_string()]),
            estimated_duration: Some(15),
            notes: None,
            recurrence: None,
            linked_note_id: None,
        },
    );

    let _ = create_task(
        conn,
        CreateTaskInput {
            title: "Mount a local project folder in Files".to_string(),
            description: Some("Browse .md, .txt, and .docx documents right on your PC.".to_string()),
            priority: Some("low".to_string()),
            due_date: Some(today),
            due_time: None,
            tag_ids: Some(vec!["workspace".to_string()]),
            estimated_duration: Some(10),
            notes: None,
            recurrence: None,
            linked_note_id: None,
        },
    );

    let _ = create_habit(
        conn,
        CreateHabitInput {
            title: "25m deep focus block".to_string(),
            frequency: Some("daily".to_string()),
        },
    );

    Ok(())
}

pub fn get_active_profile(state: &ProfilesState) -> Result<Profile, String> {
    state
        .profiles
        .iter()
        .find(|p| p.id == state.active_profile_id)
        .or_else(|| state.profiles.first())
        .cloned()
        .ok_or_else(|| "No active profile found".to_string())
}

pub fn create_profile(
    state: &mut ProfilesState,
    name: String,
    custom_path: Option<String>,
    accent_id: Option<String>,
) -> Result<Profile, String> {
    let trimmed = name.trim();
    if trimmed.is_empty() {
        return Err("Profile name cannot be empty".to_string());
    }

    let safe_folder = sanitize_filename(trimmed);
    let vault_path = match custom_path {
        Some(p) if !p.trim().is_empty() => PathBuf::from(p.trim()),
        _ => default_phour_root().join(safe_folder),
    };

    ensure_profile_layout(&vault_path)?;

    let profile = Profile {
        id: Uuid::new_v4().to_string(),
        name: trimmed.to_string(),
        vault_path: vault_path.to_string_lossy().to_string(),
        accent_id: accent_id.unwrap_or_else(|| "violet".to_string()),
        cover_preset: None,
        cover_color: None,
        cover_image_path: None,
        icon_preset: None,
        created_at: now_iso(),
    };

    state.active_profile_id = profile.id.clone();
    state.profiles.push(profile.clone());
    save_profiles_state(state)?;
    Ok(profile)
}

pub fn rename_profile(
    state: &mut ProfilesState,
    profile_id: &str,
    name: String,
    accent_id: Option<String>,
) -> Result<ProfilesState, String> {
    let trimmed = name.trim();
    if trimmed.is_empty() {
        return Err("Workspace name cannot be empty".to_string());
    }
    let found = state
        .profiles
        .iter_mut()
        .find(|p| p.id == profile_id)
        .ok_or_else(|| "Workspace not found".to_string())?;
    found.name = trimmed.to_string();
    if let Some(acc) = accent_id {
        if !acc.trim().is_empty() {
            found.accent_id = acc;
        }
    }
    save_profiles_state(state)?;
    Ok(state.clone())
}

/// Removes a workspace bookmark from profiles.json ONLY — NEVER deletes any files on disk.
pub fn remove_profile(state: &mut ProfilesState, profile_id: &str) -> Result<ProfilesState, String> {
    if state.profiles.len() <= 1 {
        return Err("You must keep at least one workspace.".to_string());
    }
    let before = state.profiles.len();
    state.profiles.retain(|p| p.id != profile_id);
    if state.profiles.len() == before {
        return Err("Workspace not found".to_string());
    }
    if state.active_profile_id == profile_id {
        state.active_profile_id = state.profiles[0].id.clone();
    }
    save_profiles_state(state)?;
    Ok(state.clone())
}

/// Updates a workspace's cover (preset scene/gradient/solid, custom hex color, or copied local image).
/// Original user image files on disk are NEVER modified or deleted.
pub fn update_profile_cover(
    state: &mut ProfilesState,
    profile_id: &str,
    cover_preset: Option<String>,
    cover_color: Option<String>,
    source_image_path: Option<String>,
    clear_image: bool,
) -> Result<ProfilesState, String> {
    let found = state
        .profiles
        .iter_mut()
        .find(|p| p.id == profile_id)
        .ok_or_else(|| "Workspace not found".to_string())?;

    let phour_dir = Path::new(&found.vault_path).join(".phour");
    fs::create_dir_all(&phour_dir).map_err(|e| format!("Failed creating .phour folder: {}", e))?;

    if let Some(src_raw) = source_image_path.filter(|s| !s.trim().is_empty()) {
        let src_path = Path::new(src_raw.trim());
        if !src_path.exists() {
            return Err("Selected cover image does not exist.".to_string());
        }
        let ext = src_path
            .extension()
            .and_then(|e| e.to_str())
            .map(|e| e.to_ascii_lowercase())
            .unwrap_or_default();
        if !matches!(ext.as_str(), "png" | "jpg" | "jpeg" | "webp" | "gif") {
            return Err("Unsupported image format. Choose PNG, JPG, WebP, or GIF.".to_string());
        }

        // Clean any old cover.<other_ext> inside .phour/ only
        for old_ext in ["png", "jpg", "jpeg", "webp", "gif"] {
            if old_ext != ext {
                let candidate = phour_dir.join(format!("cover.{}", old_ext));
                if candidate.exists() {
                    let _ = fs::remove_file(candidate);
                }
            }
        }

        let dest_path = phour_dir.join(format!("cover.{}", ext));
        fs::copy(src_path, &dest_path)
            .map_err(|e| format!("Failed copying cover image into workspace vault: {}", e))?;

        found.cover_image_path = Some(dest_path.to_string_lossy().to_string());
        found.cover_preset = None;
        found.cover_color = None;
    } else if clear_image || cover_preset.is_some() || cover_color.is_some() {
        for old_ext in ["png", "jpg", "jpeg", "webp", "gif"] {
            let candidate = phour_dir.join(format!("cover.{}", old_ext));
            if candidate.exists() {
                let _ = fs::remove_file(candidate);
            }
        }
        found.cover_image_path = None;
        found.cover_preset = cover_preset.filter(|s| !s.trim().is_empty());
        found.cover_color = cover_color.filter(|s| !s.trim().is_empty());
    }

    save_profiles_state(state)?;
    Ok(state.clone())
}

pub fn update_profile_icon(
    state: &mut ProfilesState,
    profile_id: &str,
    icon_preset: Option<String>,
) -> Result<ProfilesState, String> {
    let found = state
        .profiles
        .iter_mut()
        .find(|p| p.id == profile_id)
        .ok_or_else(|| "Workspace not found".to_string())?;
    found.icon_preset = icon_preset.filter(|s| !s.trim().is_empty());
    save_profiles_state(state)?;
    Ok(state.clone())
}

// ---------------------------------------------------------------------------
// Tasks CRUD
// ---------------------------------------------------------------------------

pub fn next_recurrence_date(current_due: Option<&str>, recurrence: &str) -> Option<String> {
    use chrono::{Datelike, Duration, NaiveDate, Weekday};
    let base = current_due
        .and_then(|s| NaiveDate::parse_from_str(s.trim(), "%Y-%m-%d").ok())
        .unwrap_or_else(|| Local::now().date_naive());

    let next = match recurrence.trim().to_ascii_lowercase().as_str() {
        "daily" => base + Duration::days(1),
        "weekdays" => {
            let mut d = base + Duration::days(1);
            while matches!(d.weekday(), Weekday::Sat | Weekday::Sun) {
                d += Duration::days(1);
            }
            d
        }
        "weekly" => base + Duration::days(7),
        "monthly" => {
            let (ny, nm) = if base.month() == 12 {
                (base.year() + 1, 1)
            } else {
                (base.year(), base.month() + 1)
            };
            let mut day = base.day();
            while NaiveDate::from_ymd_opt(ny, nm, day).is_none() && day > 1 {
                day -= 1;
            }
            NaiveDate::from_ymd_opt(ny, nm, day)?
        }
        _ => return None,
    };

    Some(next.format("%Y-%m-%d").to_string())
}

fn normalize_recurrence(raw: Option<String>) -> Option<String> {
    raw.map(|s| s.trim().to_ascii_lowercase()).filter(|s| {
        matches!(s.as_str(), "daily" | "weekdays" | "weekly" | "monthly")
    })
}

pub fn list_tasks(conn: &Connection) -> Result<Vec<Task>, String> {
    let mut stmt = conn
        .prepare(
            "SELECT id, remote_id, title, description, completed, archived, priority,
                    due_date, due_time, tag_ids_json, estimated_duration, completed_at,
                    notes, recurrence, linked_note_id, created_at, updated_at
             FROM tasks
             WHERE deleted_at IS NULL
             ORDER BY completed ASC, created_at DESC",
        )
        .map_err(|e| e.to_string())?;

    let rows = stmt
        .query_map([], |row| {
            let tags_json: String = row.get(9)?;
            let tag_ids: Vec<String> = serde_json::from_str(&tags_json).unwrap_or_default();
            Ok(Task {
                id: row.get(0)?,
                remote_id: row.get(1)?,
                title: row.get(2)?,
                description: row.get(3)?,
                completed: row.get::<_, i64>(4)? != 0,
                archived: row.get::<_, i64>(5)? != 0,
                priority: row.get(6)?,
                due_date: row.get(7)?,
                due_time: row.get(8)?,
                tag_ids,
                estimated_duration: row.get(10)?,
                completed_at: row.get(11)?,
                notes: row.get(12)?,
                recurrence: row.get(13)?,
                linked_note_id: row.get(14)?,
                created_at: row.get(15)?,
                updated_at: row.get(16)?,
            })
        })
        .map_err(|e| e.to_string())?;

    let mut result = Vec::new();
    for item in rows {
        result.push(item.map_err(|e| e.to_string())?);
    }
    Ok(result)
}

pub fn create_task(conn: &Connection, input: CreateTaskInput) -> Result<Task, String> {
    let title = input.title.trim().to_string();
    if title.is_empty() {
        return Err("Task title cannot be empty".to_string());
    }
    let id = Uuid::new_v4().to_string();
    let now = now_iso();
    let priority = input.priority.unwrap_or_else(|| "medium".to_string());
    let tag_ids = input.tag_ids.unwrap_or_default();
    let tags_json = serde_json::to_string(&tag_ids).unwrap_or_else(|_| "[]".to_string());
    let recurrence = normalize_recurrence(input.recurrence);
    let linked_note_id = input.linked_note_id.filter(|s| !s.trim().is_empty());

    conn.execute(
        "INSERT INTO tasks (id, title, description, completed, archived, priority, due_date, due_time, tag_ids_json, estimated_duration, notes, recurrence, linked_note_id, created_at, updated_at)
         VALUES (?1, ?2, ?3, 0, 0, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?12)",
        params![
            id,
            title,
            input.description,
            priority,
            input.due_date,
            input.due_time,
            tags_json,
            input.estimated_duration,
            input.notes,
            recurrence,
            linked_note_id,
            now
        ],
    )
    .map_err(|e| e.to_string())?;

    Ok(Task {
        id,
        remote_id: None,
        title,
        description: input.description,
        completed: false,
        archived: false,
        priority,
        due_date: input.due_date,
        due_time: input.due_time,
        tag_ids,
        estimated_duration: input.estimated_duration,
        completed_at: None,
        notes: input.notes,
        recurrence,
        linked_note_id,
        created_at: now.clone(),
        updated_at: now,
    })
}

pub fn update_task(conn: &Connection, input: UpdateTaskInput) -> Result<Task, String> {
    let mut existing = list_tasks(conn)?
        .into_iter()
        .find(|t| t.id == input.id)
        .ok_or_else(|| "Task not found".to_string())?;
    let was_completed = existing.completed;

    if let Some(title) = input.title {
        existing.title = title.trim().to_string();
    }
    if let Some(description) = input.description {
        existing.description = if description.is_empty() { None } else { Some(description) };
    }
    if let Some(completed) = input.completed {
        existing.completed = completed;
        existing.completed_at = if completed { Some(now_iso()) } else { None };
    }
    if let Some(archived) = input.archived {
        existing.archived = archived;
    }
    if let Some(priority) = input.priority {
        existing.priority = priority;
    }
    if let Some(due_date) = input.due_date {
        existing.due_date = if due_date.is_empty() { None } else { Some(due_date) };
    }
    if let Some(due_time) = input.due_time {
        existing.due_time = if due_time.is_empty() { None } else { Some(due_time) };
    }
    if let Some(tag_ids) = input.tag_ids {
        existing.tag_ids = tag_ids;
    }
    if let Some(estimated_duration) = input.estimated_duration {
        existing.estimated_duration = Some(estimated_duration);
    }
    if let Some(notes) = input.notes {
        existing.notes = if notes.is_empty() { None } else { Some(notes) };
    }
    if let Some(rec) = input.recurrence {
        existing.recurrence = normalize_recurrence(Some(rec));
    }
    if let Some(note_id) = input.linked_note_id {
        existing.linked_note_id = if note_id.trim().is_empty() { None } else { Some(note_id) };
    }

    existing.updated_at = now_iso();
    let tags_json = serde_json::to_string(&existing.tag_ids).unwrap_or_else(|_| "[]".to_string());

    conn.execute(
        "UPDATE tasks
         SET title = ?2, description = ?3, completed = ?4, archived = ?5, priority = ?6,
             due_date = ?7, due_time = ?8, tag_ids_json = ?9, estimated_duration = ?10,
             completed_at = ?11, notes = ?12, recurrence = ?13, linked_note_id = ?14, updated_at = ?15
         WHERE id = ?1",
        params![
            existing.id,
            existing.title,
            existing.description,
            if existing.completed { 1 } else { 0 },
            if existing.archived { 1 } else { 0 },
            existing.priority,
            existing.due_date,
            existing.due_time,
            tags_json,
            existing.estimated_duration,
            existing.completed_at,
            existing.notes,
            existing.recurrence,
            existing.linked_note_id,
            existing.updated_at
        ],
    )
    .map_err(|e| e.to_string())?;

    // Auto-spawn the next occurrence when completing a recurring task
    if !was_completed && existing.completed {
        if let Some(ref rec) = existing.recurrence {
            if let Some(next_due) = next_recurrence_date(existing.due_date.as_deref(), rec) {
                let _ = create_task(
                    conn,
                    CreateTaskInput {
                        title: existing.title.clone(),
                        description: existing.description.clone(),
                        priority: Some(existing.priority.clone()),
                        due_date: Some(next_due),
                        due_time: existing.due_time.clone(),
                        tag_ids: Some(existing.tag_ids.clone()),
                        estimated_duration: existing.estimated_duration,
                        notes: existing.notes.clone(),
                        recurrence: Some(rec.clone()),
                        linked_note_id: existing.linked_note_id.clone(),
                    },
                );
            }
        }
    }

    Ok(existing)
}

pub fn delete_task(conn: &Connection, id: &str) -> Result<(), String> {
    let now = now_iso();
    let remote_id: Option<String> = conn
        .query_row("SELECT remote_id FROM tasks WHERE id = ?1", params![id], |r| r.get(0))
        .optional()
        .map_err(|e| e.to_string())?
        .flatten();

    conn.execute(
        "UPDATE tasks SET deleted_at = ?2, updated_at = ?2 WHERE id = ?1",
        params![id, now],
    )
    .map_err(|e| e.to_string())?;

    record_tombstone(conn, "task", id, remote_id.as_deref(), &now)
}

// ---------------------------------------------------------------------------
// Habits CRUD
// ---------------------------------------------------------------------------

pub fn list_habits(conn: &Connection) -> Result<Vec<Habit>, String> {
    let mut stmt = conn
        .prepare(
            "SELECT id, remote_id, title, frequency, streak, completed_dates_json, created_at, updated_at
             FROM habits
             WHERE deleted_at IS NULL
             ORDER BY created_at ASC",
        )
        .map_err(|e| e.to_string())?;

    let rows = stmt
        .query_map([], |row| {
            let dates_json: String = row.get(5)?;
            let completed_dates: Vec<String> = serde_json::from_str(&dates_json).unwrap_or_default();
            let streak = compute_streak(&completed_dates);
            Ok(Habit {
                id: row.get(0)?,
                remote_id: row.get(1)?,
                title: row.get(2)?,
                frequency: row.get(3)?,
                streak,
                completed_dates,
                created_at: row.get(6)?,
                updated_at: row.get(7)?,
            })
        })
        .map_err(|e| e.to_string())?;

    let mut result = Vec::new();
    for item in rows {
        result.push(item.map_err(|e| e.to_string())?);
    }
    Ok(result)
}

pub fn create_habit(conn: &Connection, input: CreateHabitInput) -> Result<Habit, String> {
    let title = input.title.trim().to_string();
    if title.is_empty() {
        return Err("Habit title cannot be empty".to_string());
    }
    let id = Uuid::new_v4().to_string();
    let frequency = input.frequency.unwrap_or_else(|| "daily".to_string());
    let now = now_iso();

    conn.execute(
        "INSERT INTO habits (id, title, frequency, streak, completed_dates_json, created_at, updated_at)
         VALUES (?1, ?2, ?3, 0, '[]', ?4, ?4)",
        params![id, title, frequency, now],
    )
    .map_err(|e| e.to_string())?;

    Ok(Habit {
        id,
        remote_id: None,
        title,
        frequency,
        streak: 0,
        completed_dates: Vec::new(),
        created_at: now.clone(),
        updated_at: now,
    })
}

pub fn merge_habit_dates(
    conn: &Connection,
    id: &str,
    incoming_dates: &[String],
) -> Result<bool, String> {
    if incoming_dates.is_empty() {
        return Ok(false);
    }
    let mut habit = list_habits(conn)?
        .into_iter()
        .find(|h| h.id == id)
        .ok_or_else(|| "Habit not found".to_string())?;

    let before_len = habit.completed_dates.len();
    for raw in incoming_dates {
        let trimmed = raw.trim();
        if trimmed.len() == 10 && !habit.completed_dates.iter().any(|d| d == trimmed) {
            habit.completed_dates.push(trimmed.to_string());
        }
    }
    if habit.completed_dates.len() == before_len {
        return Ok(false);
    }

    habit.completed_dates.sort();
    habit.completed_dates.dedup();
    habit.streak = compute_streak(&habit.completed_dates);
    habit.updated_at = now_iso();
    let dates_json =
        serde_json::to_string(&habit.completed_dates).unwrap_or_else(|_| "[]".to_string());

    conn.execute(
        "UPDATE habits SET streak = ?2, completed_dates_json = ?3, updated_at = ?4 WHERE id = ?1",
        params![habit.id, habit.streak, dates_json, habit.updated_at],
    )
    .map_err(|e| e.to_string())?;

    Ok(true)
}

pub fn toggle_habit_date(conn: &Connection, id: &str, date_iso: &str) -> Result<Habit, String> {
    let mut habit = list_habits(conn)?
        .into_iter()
        .find(|h| h.id == id)
        .ok_or_else(|| "Habit not found".to_string())?;

    if let Some(pos) = habit.completed_dates.iter().position(|d| d == date_iso) {
        habit.completed_dates.remove(pos);
    } else {
        habit.completed_dates.push(date_iso.to_string());
        habit.completed_dates.sort();
        habit.completed_dates.dedup();
    }

    habit.streak = compute_streak(&habit.completed_dates);
    habit.updated_at = now_iso();
    let dates_json =
        serde_json::to_string(&habit.completed_dates).unwrap_or_else(|_| "[]".to_string());

    conn.execute(
        "UPDATE habits SET streak = ?2, completed_dates_json = ?3, updated_at = ?4 WHERE id = ?1",
        params![habit.id, habit.streak, dates_json, habit.updated_at],
    )
    .map_err(|e| e.to_string())?;

    Ok(habit)
}

pub fn delete_habit(conn: &Connection, id: &str) -> Result<(), String> {
    let now = now_iso();
    let remote_id: Option<String> = conn
        .query_row("SELECT remote_id FROM habits WHERE id = ?1", params![id], |r| r.get(0))
        .optional()
        .map_err(|e| e.to_string())?
        .flatten();

    conn.execute(
        "UPDATE habits SET deleted_at = ?2, updated_at = ?2 WHERE id = ?1",
        params![id, now],
    )
    .map_err(|e| e.to_string())?;

    record_tombstone(conn, "habit", id, remote_id.as_deref(), &now)
}

fn compute_streak(dates: &[String]) -> i64 {
    let set: HashSet<&str> = dates.iter().map(|s| s.as_str()).collect();
    let mut cursor = Local::now().date_naive();
    let today_str = cursor.format("%Y-%m-%d").to_string();

    if !set.contains(today_str.as_str()) {
        if let Some(yesterday) = cursor.pred_opt() {
            cursor = yesterday;
        }
    }

    let mut streak = 0i64;
    loop {
        let key = cursor.format("%Y-%m-%d").to_string();
        if set.contains(key.as_str()) {
            streak += 1;
            match cursor.pred_opt() {
                Some(prev) => cursor = prev,
                None => break,
            }
        } else {
            break;
        }
    }
    let _ = NaiveDate::from_ymd_opt(2026, 1, 1);
    streak
}

// ---------------------------------------------------------------------------
// Focus Sessions
// ---------------------------------------------------------------------------

pub fn list_focus_sessions(conn: &Connection) -> Result<Vec<FocusSession>, String> {
    let mut stmt = conn
        .prepare(
            "SELECT id, remote_id, duration, completed, started_at, ended_at, updated_at
             FROM focus_sessions
             ORDER BY started_at DESC
             LIMIT 100",
        )
        .map_err(|e| e.to_string())?;

    let rows = stmt
        .query_map([], |row| {
            Ok(FocusSession {
                id: row.get(0)?,
                remote_id: row.get(1)?,
                duration: row.get(2)?,
                completed: row.get::<_, i64>(3)? != 0,
                started_at: row.get(4)?,
                ended_at: row.get(5)?,
                updated_at: row.get(6)?,
            })
        })
        .map_err(|e| e.to_string())?;

    let mut result = Vec::new();
    for item in rows {
        result.push(item.map_err(|e| e.to_string())?);
    }
    Ok(result)
}

pub fn create_focus_session(
    conn: &Connection,
    input: CreateFocusSessionInput,
) -> Result<FocusSession, String> {
    let id = Uuid::new_v4().to_string();
    let now = now_iso();
    conn.execute(
        "INSERT INTO focus_sessions (id, duration, completed, started_at, ended_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
        params![
            id,
            input.duration,
            if input.completed { 1 } else { 0 },
            input.started_at,
            input.ended_at,
            now
        ],
    )
    .map_err(|e| e.to_string())?;

    Ok(FocusSession {
        id,
        remote_id: None,
        duration: input.duration,
        completed: input.completed,
        started_at: input.started_at,
        ended_at: input.ended_at,
        updated_at: now,
    })
}

// ---------------------------------------------------------------------------
// Vault Notes (.md / .txt real files on disk + SQLite index)
// ---------------------------------------------------------------------------

pub fn sync_vault_files_to_index(conn: &Connection, vault_path: &Path) -> Result<(), String> {
    for (subdir, is_sticky) in [("notes", false), ("stickies", true)] {
        let dir = vault_path.join(subdir);
        if !dir.exists() {
            continue;
        }
        let entries = fs::read_dir(&dir).map_err(|e| e.to_string())?;
        for entry in entries.flatten() {
            let path = entry.path();
            if !path.is_file() {
                continue;
            }
            let ext = path
                .extension()
                .and_then(|e| e.to_str())
                .unwrap_or("")
                .to_ascii_lowercase();
            if ext != "md" && ext != "txt" {
                continue;
            }
            let path_str = path.to_string_lossy().to_string();
            let exists: Option<String> = conn
                .query_row(
                    "SELECT id FROM notes_index WHERE file_path = ?1",
                    params![path_str],
                    |r| r.get(0),
                )
                .optional()
                .map_err(|e| e.to_string())?;

            if exists.is_none() {
                let file_name = path
                    .file_name()
                    .and_then(|n| n.to_str())
                    .unwrap_or("Untitled.md")
                    .to_string();
                let title = path
                    .file_stem()
                    .and_then(|n| n.to_str())
                    .unwrap_or("Untitled")
                    .to_string();
                let id = Uuid::new_v4().to_string();
                let now = now_iso();
                let color = if is_sticky { "amber" } else { "default" };
                let _ = conn.execute(
                    "INSERT INTO notes_index (id, title, file_name, file_path, extension, color, is_sticky, updated_at)
                     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
                    params![
                        id,
                        title,
                        file_name,
                        path_str,
                        ext,
                        color,
                        if is_sticky { 1 } else { 0 },
                        now
                    ],
                );
            }
        }
    }
    Ok(())
}

pub fn list_notes(conn: &Connection, vault_path: &Path) -> Result<Vec<NoteItem>, String> {
    sync_vault_files_to_index(conn, vault_path)?;
    let mut stmt = conn
        .prepare(
            "SELECT id, remote_id, title, file_name, file_path, extension, color, folder, pinned, is_sticky, updated_at
             FROM notes_index
             WHERE deleted_at IS NULL
             ORDER BY pinned DESC, updated_at DESC",
        )
        .map_err(|e| e.to_string())?;

    let rows = stmt
        .query_map([], |row| {
            Ok((
                row.get::<_, String>(0)?,
                row.get::<_, Option<String>>(1)?,
                row.get::<_, String>(2)?,
                row.get::<_, String>(3)?,
                row.get::<_, String>(4)?,
                row.get::<_, String>(5)?,
                row.get::<_, String>(6)?,
                row.get::<_, String>(7)?,
                row.get::<_, i64>(8)? != 0,
                row.get::<_, i64>(9)? != 0,
                row.get::<_, String>(10)?,
            ))
        })
        .map_err(|e| e.to_string())?;

    let mut result = Vec::new();
    for row in rows {
        let (id, remote_id, title, file_name, file_path, extension, color, folder, pinned, is_sticky, updated_at) =
            row.map_err(|e| e.to_string())?;
        if !Path::new(&file_path).exists() {
            continue;
        }
        let content = fs::read_to_string(&file_path).unwrap_or_default();
        let excerpt = build_excerpt(&content);
        result.push(NoteItem {
            id,
            remote_id,
            title,
            file_name,
            file_path,
            extension,
            content,
            excerpt,
            color,
            folder,
            pinned,
            is_sticky,
            updated_at,
        });
    }
    Ok(result)
}

pub fn get_note(conn: &Connection, id: &str) -> Result<NoteItem, String> {
    let row = conn
        .query_row(
            "SELECT id, remote_id, title, file_name, file_path, extension, color, folder, pinned, is_sticky, updated_at
             FROM notes_index WHERE id = ?1 AND deleted_at IS NULL",
            params![id],
            |r| {
                Ok((
                    r.get::<_, String>(0)?,
                    r.get::<_, Option<String>>(1)?,
                    r.get::<_, String>(2)?,
                    r.get::<_, String>(3)?,
                    r.get::<_, String>(4)?,
                    r.get::<_, String>(5)?,
                    r.get::<_, String>(6)?,
                    r.get::<_, String>(7)?,
                    r.get::<_, i64>(8)? != 0,
                    r.get::<_, i64>(9)? != 0,
                    r.get::<_, String>(10)?,
                ))
            },
        )
        .map_err(|_| "Note not found".to_string())?;

    let content = fs::read_to_string(&row.4).unwrap_or_default();
    let excerpt = build_excerpt(&content);
    Ok(NoteItem {
        id: row.0,
        remote_id: row.1,
        title: row.2,
        file_name: row.3,
        file_path: row.4,
        extension: row.5,
        content,
        excerpt,
        color: row.6,
        folder: row.7,
        pinned: row.8,
        is_sticky: row.9,
        updated_at: row.10,
    })
}

pub fn create_note(
    conn: &Connection,
    vault_path: &Path,
    input: CreateNoteInput,
) -> Result<NoteItem, String> {
    let title = if input.title.trim().is_empty() {
        "Untitled note".to_string()
    } else {
        input.title.trim().to_string()
    };
    let ext = match input.extension.as_deref() {
        Some("txt") => "txt".to_string(),
        _ => "md".to_string(),
    };
    let is_sticky = input.is_sticky.unwrap_or(false);
    let pinned = input.pinned.unwrap_or(false);
    let folder_name = input.folder.unwrap_or_default().trim().to_string();
    let color = input.color.unwrap_or_else(|| {
        if is_sticky {
            "amber".to_string()
        } else {
            "default".to_string()
        }
    });
    let content = input.content.unwrap_or_default();
    let folder = vault_path.join(if is_sticky { "stickies" } else { "notes" });
    fs::create_dir_all(&folder).map_err(|e| e.to_string())?;

    let base_slug = sanitize_filename(&title);
    let mut candidate = folder.join(format!("{}.{}", base_slug, ext));
    let mut counter = 2usize;
    while candidate.exists() {
        candidate = folder.join(format!("{} {}.{}", base_slug, counter, ext));
        counter += 1;
    }

    fs::write(&candidate, &content).map_err(|e| format!("Failed writing note file: {}", e))?;

    let id = Uuid::new_v4().to_string();
    let file_name = candidate
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("Untitled.md")
        .to_string();
    let file_path = candidate.to_string_lossy().to_string();
    let now = now_iso();

    // Clear any previously soft-deleted row holding this exact file_path so restoring or recreating a note never violates UNIQUE(file_path).
    let _ = conn.execute(
        "DELETE FROM notes_index WHERE file_path = ?1 AND deleted_at IS NOT NULL",
        params![file_path],
    );

    conn.execute(
        "INSERT INTO notes_index (id, title, file_name, file_path, extension, color, folder, pinned, is_sticky, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)",
        params![
            id,
            title,
            file_name,
            file_path,
            ext,
            color,
            folder_name,
            if pinned { 1 } else { 0 },
            if is_sticky { 1 } else { 0 },
            now
        ],
    )
    .map_err(|e| e.to_string())?;

    Ok(NoteItem {
        id,
        remote_id: None,
        title,
        file_name,
        file_path,
        extension: ext,
        excerpt: build_excerpt(&content),
        content,
        color,
        folder: folder_name,
        pinned,
        is_sticky,
        updated_at: now,
    })
}

pub fn update_note(conn: &Connection, input: UpdateNoteInput) -> Result<NoteItem, String> {
    let mut note = get_note(conn, &input.id)?;

    if let Some(title) = input.title {
        let trimmed = title.trim();
        if !trimmed.is_empty() {
            note.title = trimmed.to_string();
        }
    }
    if let Some(content) = input.content {
        if let Some(parent) = Path::new(&note.file_path).parent() {
            let _ = fs::create_dir_all(parent);
        }
        fs::write(&note.file_path, &content)
            .map_err(|e| format!("Failed saving note to disk: {}", e))?;
        note.content = content;
        note.excerpt = build_excerpt(&note.content);
    }
    if let Some(color) = input.color {
        note.color = color;
    }
    if let Some(folder) = input.folder {
        note.folder = folder.trim().to_string();
    }
    if let Some(pinned) = input.pinned {
        note.pinned = pinned;
    }
    if let Some(is_sticky) = input.is_sticky {
        note.is_sticky = is_sticky;
    }

    note.updated_at = now_iso();
    conn.execute(
        "UPDATE notes_index SET title = ?2, color = ?3, folder = ?4, pinned = ?5, is_sticky = ?6, updated_at = ?7 WHERE id = ?1",
        params![
            note.id,
            note.title,
            note.color,
            note.folder,
            if note.pinned { 1 } else { 0 },
            if note.is_sticky { 1 } else { 0 },
            note.updated_at
        ],
    )
    .map_err(|e| e.to_string())?;

    Ok(note)
}

pub fn delete_note(conn: &Connection, id: &str) -> Result<(), String> {
    let note = get_note(conn, id)?;
    let now = now_iso();

    // Safe delete: move vault note to <vault>/.phour/trash/ instead of destroying permanently.
    let src = Path::new(&note.file_path);
    if src.exists() {
        let trash_dir = src
            .parent()
            .and_then(|p| p.parent())
            .map(|vault| vault.join(".phour").join("trash"));
        if let Some(dir) = trash_dir {
            if fs::create_dir_all(&dir).is_ok() {
                let target = dir.join(format!("{}-{}", &id[..8.min(id.len())], note.file_name));
                if fs::rename(src, &target).is_err() && fs::copy(src, &target).is_ok() {
                    let _ = fs::remove_file(src);
                }
            }
        }
    }

    conn.execute(
        "UPDATE notes_index SET deleted_at = ?2, updated_at = ?2 WHERE id = ?1",
        params![id, now],
    )
    .map_err(|e| e.to_string())?;

    let _ = conn.execute("DELETE FROM sticky_windows WHERE note_id = ?1", params![id]);

    record_tombstone(conn, "note", id, note.remote_id.as_deref(), &now)
}

// ---------------------------------------------------------------------------
// Sticky Windows State
// ---------------------------------------------------------------------------

pub fn get_sticky_state(conn: &Connection, note_id: &str) -> Result<Option<StickyWindowState>, String> {
    conn.query_row(
        "SELECT note_id, x, y, width, height, color, always_on_top, is_open
         FROM sticky_windows WHERE note_id = ?1",
        params![note_id],
        |row| {
            Ok(StickyWindowState {
                note_id: row.get(0)?,
                x: row.get(1)?,
                y: row.get(2)?,
                width: row.get(3)?,
                height: row.get(4)?,
                color: row.get(5)?,
                always_on_top: row.get::<_, i64>(6)? != 0,
                is_open: row.get::<_, i64>(7)? != 0,
            })
        },
    )
    .optional()
    .map_err(|e| e.to_string())
}

pub fn upsert_sticky_state(conn: &Connection, state: &StickyWindowState) -> Result<(), String> {
    conn.execute(
        "INSERT INTO sticky_windows (note_id, x, y, width, height, color, always_on_top, is_open)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)
         ON CONFLICT(note_id) DO UPDATE SET
            x = excluded.x,
            y = excluded.y,
            width = excluded.width,
            height = excluded.height,
            color = excluded.color,
            always_on_top = excluded.always_on_top,
            is_open = excluded.is_open",
        params![
            state.note_id,
            state.x,
            state.y,
            state.width,
            state.height,
            state.color,
            if state.always_on_top { 1 } else { 0 },
            if state.is_open { 1 } else { 0 }
        ],
    )
    .map_err(|e| e.to_string())?;
    Ok(())
}

// ---------------------------------------------------------------------------
// Mounted PC Folders (Local Files Workspace)
// ---------------------------------------------------------------------------

pub fn list_mounted_folders(conn: &Connection) -> Result<Vec<MountedFolder>, String> {
    let mut stmt = conn
        .prepare(
            "SELECT id, label, abs_path, pinned, created_at
             FROM mounted_folders
             ORDER BY pinned DESC, created_at ASC",
        )
        .map_err(|e| e.to_string())?;

    let rows = stmt
        .query_map([], |row| {
            Ok(MountedFolder {
                id: row.get(0)?,
                label: row.get(1)?,
                abs_path: row.get(2)?,
                pinned: row.get::<_, i64>(3)? != 0,
                created_at: row.get(4)?,
            })
        })
        .map_err(|e| e.to_string())?;

    let mut result = Vec::new();
    for item in rows {
        result.push(item.map_err(|e| e.to_string())?);
    }
    Ok(result)
}

pub fn mount_folder(conn: &Connection, abs_path: &str, label: Option<String>) -> Result<MountedFolder, String> {
    let p = Path::new(abs_path);
    if !p.exists() || !p.is_dir() {
        return Err("Selected path is not a valid folder".to_string());
    }
    let resolved_label = label
        .filter(|l| !l.trim().is_empty())
        .unwrap_or_else(|| {
            p.file_name()
                .and_then(|n| n.to_str())
                .unwrap_or("Folder")
                .to_string()
        });

    let id = Uuid::new_v4().to_string();
    let now = now_iso();
    conn.execute(
        "INSERT OR REPLACE INTO mounted_folders (id, label, abs_path, pinned, created_at)
         VALUES (?1, ?2, ?3, 1, ?4)",
        params![id, resolved_label, abs_path, now],
    )
    .map_err(|e| e.to_string())?;

    Ok(MountedFolder {
        id,
        label: resolved_label,
        abs_path: abs_path.to_string(),
        pinned: true,
        created_at: now,
    })
}

pub fn unmount_folder(conn: &Connection, id: &str) -> Result<(), String> {
    conn.execute("DELETE FROM mounted_folders WHERE id = ?1", params![id])
        .map_err(|e| e.to_string())?;
    Ok(())
}

// ---------------------------------------------------------------------------
// Sync Links & Tombstones
// ---------------------------------------------------------------------------

pub fn get_sync_link(conn: &Connection, profile_id: &str) -> Result<Option<SyncLink>, String> {
    conn.query_row(
        "SELECT profile_id, remote_workspace_id, remote_workspace_name, last_synced_at
         FROM sync_links WHERE profile_id = ?1",
        params![profile_id],
        |r| {
            Ok(SyncLink {
                profile_id: r.get(0)?,
                remote_workspace_id: r.get(1)?,
                remote_workspace_name: r.get(2)?,
                last_synced_at: r.get(3)?,
            })
        },
    )
    .optional()
    .map_err(|e| e.to_string())
}

pub fn save_sync_link(conn: &Connection, link: &SyncLink) -> Result<(), String> {
    conn.execute(
        "INSERT INTO sync_links (profile_id, remote_workspace_id, remote_workspace_name, last_synced_at)
         VALUES (?1, ?2, ?3, ?4)
         ON CONFLICT(profile_id) DO UPDATE SET
            remote_workspace_id = excluded.remote_workspace_id,
            remote_workspace_name = excluded.remote_workspace_name,
            last_synced_at = excluded.last_synced_at",
        params![
            link.profile_id,
            link.remote_workspace_id,
            link.remote_workspace_name,
            link.last_synced_at
        ],
    )
    .map_err(|e| e.to_string())?;
    Ok(())
}

fn record_tombstone(
    conn: &Connection,
    entity_type: &str,
    entity_id: &str,
    remote_id: Option<&str>,
    deleted_at: &str,
) -> Result<(), String> {
    conn.execute(
        "INSERT INTO sync_tombstones (entity_type, entity_id, remote_id, deleted_at)
         VALUES (?1, ?2, ?3, ?4)",
        params![entity_type, entity_id, remote_id, deleted_at],
    )
    .map_err(|e| e.to_string())?;
    Ok(())
}

#[derive(Debug, Clone)]
pub struct TombstoneRow {
    pub entity_type: String,
    pub remote_id: String,
}

pub fn list_tombstones(conn: &Connection) -> Result<Vec<TombstoneRow>, String> {
    let mut stmt = conn
        .prepare("SELECT entity_type, remote_id FROM sync_tombstones WHERE remote_id IS NOT NULL")
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map([], |r| {
            Ok(TombstoneRow {
                entity_type: r.get(0)?,
                remote_id: r.get(1)?,
            })
        })
        .map_err(|e| e.to_string())?;
    let mut out = Vec::new();
    for row in rows {
        out.push(row.map_err(|e| e.to_string())?);
    }
    Ok(out)
}

pub fn clear_tombstones(conn: &Connection) -> Result<(), String> {
    conn.execute("DELETE FROM sync_tombstones", [])
        .map_err(|e| e.to_string())?;
    Ok(())
}

pub fn set_remote_id(
    conn: &Connection,
    table: &str,
    local_id: &str,
    remote_id: &str,
) -> Result<(), String> {
    let sql = match table {
        "tasks" => "UPDATE tasks SET remote_id = ?2 WHERE id = ?1",
        "habits" => "UPDATE habits SET remote_id = ?2 WHERE id = ?1",
        "focus_sessions" => "UPDATE focus_sessions SET remote_id = ?2 WHERE id = ?1",
        "notes_index" => "UPDATE notes_index SET remote_id = ?2 WHERE id = ?1",
        _ => return Err("Unsupported sync table".to_string()),
    };
    conn.execute(sql, params![local_id, remote_id])
        .map_err(|e| e.to_string())?;
    Ok(())
}

pub fn update_sync_link_timestamp(
    conn: &Connection,
    profile_id: &str,
    synced_at: &str,
) -> Result<(), String> {
    conn.execute(
        "UPDATE sync_links SET last_synced_at = ?2 WHERE profile_id = ?1",
        params![profile_id, synced_at],
    )
    .map_err(|e| e.to_string())?;
    Ok(())
}

#[allow(clippy::too_many_arguments)]
pub fn upsert_task_from_remote(
    conn: &Connection,
    remote_id: &str,
    title: &str,
    description: Option<&str>,
    completed: bool,
    archived: bool,
    priority: &str,
    due_date: Option<&str>,
    due_time: Option<&str>,
    tag_ids: &[String],
    estimated_duration: Option<i64>,
    completed_at: Option<&str>,
    notes: Option<&str>,
    created_at: &str,
    updated_at: &str,
) -> Result<(), String> {
    let tags_json = serde_json::to_string(tag_ids).unwrap_or_else(|_| "[]".to_string());
    let existing_id: Option<String> = conn
        .query_row(
            "SELECT id FROM tasks WHERE remote_id = ?1",
            params![remote_id],
            |r| r.get(0),
        )
        .optional()
        .map_err(|e| e.to_string())?;

    if let Some(local_id) = existing_id {
        conn.execute(
            "UPDATE tasks
             SET title = ?2, description = ?3, completed = ?4, archived = ?5, priority = ?6,
                 due_date = ?7, due_time = ?8, tag_ids_json = ?9, estimated_duration = ?10,
                 completed_at = ?11, notes = ?12, updated_at = ?13, deleted_at = NULL
             WHERE id = ?1",
            params![
                local_id,
                title,
                description,
                if completed { 1 } else { 0 },
                if archived { 1 } else { 0 },
                priority,
                due_date,
                due_time,
                tags_json,
                estimated_duration,
                completed_at,
                notes,
                updated_at
            ],
        )
        .map_err(|e| e.to_string())?;
    } else {
        let new_id = Uuid::new_v4().to_string();
        conn.execute(
            "INSERT INTO tasks (id, remote_id, title, description, completed, archived, priority, due_date, due_time, tag_ids_json, estimated_duration, completed_at, notes, created_at, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15)",
            params![
                new_id,
                remote_id,
                title,
                description,
                if completed { 1 } else { 0 },
                if archived { 1 } else { 0 },
                priority,
                due_date,
                due_time,
                tags_json,
                estimated_duration,
                completed_at,
                notes,
                created_at,
                updated_at
            ],
        )
        .map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[allow(clippy::too_many_arguments)]
pub fn upsert_habit_from_remote(
    conn: &Connection,
    remote_id: &str,
    title: &str,
    frequency: &str,
    streak: i64,
    completed_dates: &[String],
    created_at: &str,
    updated_at: &str,
) -> Result<(), String> {
    let dates_json = serde_json::to_string(completed_dates).unwrap_or_else(|_| "[]".to_string());
    let existing_id: Option<String> = conn
        .query_row(
            "SELECT id FROM habits WHERE remote_id = ?1",
            params![remote_id],
            |r| r.get(0),
        )
        .optional()
        .map_err(|e| e.to_string())?;

    if let Some(local_id) = existing_id {
        conn.execute(
            "UPDATE habits
             SET title = ?2, frequency = ?3, streak = ?4, completed_dates_json = ?5,
                 updated_at = ?6, deleted_at = NULL
             WHERE id = ?1",
            params![local_id, title, frequency, streak, dates_json, updated_at],
        )
        .map_err(|e| e.to_string())?;
    } else {
        let new_id = Uuid::new_v4().to_string();
        conn.execute(
            "INSERT INTO habits (id, remote_id, title, frequency, streak, completed_dates_json, created_at, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
            params![new_id, remote_id, title, frequency, streak, dates_json, created_at, updated_at],
        )
        .map_err(|e| e.to_string())?;
    }
    Ok(())
}

pub fn upsert_focus_from_remote(
    conn: &Connection,
    remote_id: &str,
    duration: i64,
    completed: bool,
    started_at: &str,
    ended_at: Option<&str>,
    updated_at: &str,
) -> Result<(), String> {
    let existing: Option<String> = conn
        .query_row(
            "SELECT id FROM focus_sessions WHERE remote_id = ?1",
            params![remote_id],
            |r| r.get(0),
        )
        .optional()
        .map_err(|e| e.to_string())?;
    if existing.is_none() {
        let new_id = Uuid::new_v4().to_string();
        conn.execute(
            "INSERT INTO focus_sessions (id, remote_id, duration, completed, started_at, ended_at, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
            params![
                new_id,
                remote_id,
                duration,
                if completed { 1 } else { 0 },
                started_at,
                ended_at,
                updated_at
            ],
        )
        .map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[allow(clippy::too_many_arguments)]
pub fn upsert_note_from_remote(
    conn: &Connection,
    vault_path: &Path,
    remote_id: &str,
    title: &str,
    content: &str,
    color: &str,
    is_sticky: bool,
    updated_at: &str,
) -> Result<(), String> {
    let existing: Option<(String, String)> = conn
        .query_row(
            "SELECT id, file_path FROM notes_index WHERE remote_id = ?1",
            params![remote_id],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .optional()
        .map_err(|e| e.to_string())?;

    if let Some((local_id, file_path)) = existing {
        fs::write(&file_path, content).map_err(|e| e.to_string())?;
        conn.execute(
            "UPDATE notes_index SET title = ?2, color = ?3, is_sticky = ?4, updated_at = ?5, deleted_at = NULL WHERE id = ?1",
            params![local_id, title, color, if is_sticky { 1 } else { 0 }, updated_at],
        )
        .map_err(|e| e.to_string())?;
    } else {
        let created = create_note(
            conn,
            vault_path,
            CreateNoteInput {
                title: title.to_string(),
                content: Some(content.to_string()),
                extension: Some("md".to_string()),
                color: Some(color.to_string()),
                folder: Some(String::new()),
                pinned: Some(false),
                is_sticky: Some(is_sticky),
            },
        )?;
        conn.execute(
            "UPDATE notes_index SET remote_id = ?2, updated_at = ?3 WHERE id = ?1",
            params![created.id, remote_id, updated_at],
        )
        .map_err(|e| e.to_string())?;
    }
    Ok(())
}

// ---------------------------------------------------------------------------
// Subtasks & Persistent Opened PC Files
// ---------------------------------------------------------------------------

pub fn list_subtasks(conn: &Connection, task_id: &str) -> Result<Vec<Subtask>, String> {
    let mut stmt = conn
        .prepare(
            "SELECT id, task_id, title, completed, sort_order
             FROM subtasks WHERE task_id = ?1 ORDER BY sort_order ASC, id ASC",
        )
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map(params![task_id], |r| {
            Ok(Subtask {
                id: r.get(0)?,
                task_id: r.get(1)?,
                title: r.get(2)?,
                completed: r.get::<_, i64>(3)? != 0,
                sort_order: r.get(4)?,
            })
        })
        .map_err(|e| e.to_string())?;
    let mut out = Vec::new();
    for item in rows {
        out.push(item.map_err(|e| e.to_string())?);
    }
    Ok(out)
}

pub fn create_subtask(conn: &Connection, task_id: &str, title: &str) -> Result<Subtask, String> {
    let trimmed = title.trim();
    if trimmed.is_empty() {
        return Err("Subtask title cannot be empty".to_string());
    }
    let id = Uuid::new_v4().to_string();
    let next_order: i64 = conn
        .query_row(
            "SELECT COALESCE(MAX(sort_order), 0) + 1 FROM subtasks WHERE task_id = ?1",
            params![task_id],
            |r| r.get(0),
        )
        .unwrap_or(1);
    conn.execute(
        "INSERT INTO subtasks (id, task_id, title, completed, sort_order) VALUES (?1, ?2, ?3, 0, ?4)",
        params![id, task_id, trimmed, next_order],
    )
    .map_err(|e| e.to_string())?;
    Ok(Subtask {
        id,
        task_id: task_id.to_string(),
        title: trimmed.to_string(),
        completed: false,
        sort_order: next_order,
    })
}

pub fn toggle_subtask(conn: &Connection, id: &str, completed: bool) -> Result<(), String> {
    conn.execute(
        "UPDATE subtasks SET completed = ?2 WHERE id = ?1",
        params![id, if completed { 1 } else { 0 }],
    )
    .map_err(|e| e.to_string())?;
    Ok(())
}

pub fn delete_subtask(conn: &Connection, id: &str) -> Result<(), String> {
    conn.execute("DELETE FROM subtasks WHERE id = ?1", params![id])
        .map_err(|e| e.to_string())?;
    Ok(())
}

pub fn list_opened_files(conn: &Connection) -> Result<Vec<OpenedFile>, String> {
    let mut stmt = conn
        .prepare("SELECT path, name, kind, last_opened_at FROM opened_files ORDER BY last_opened_at DESC LIMIT 30")
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map([], |r| {
            Ok(OpenedFile {
                path: r.get(0)?,
                name: r.get(1)?,
                kind: r.get(2)?,
                last_opened_at: r.get(3)?,
            })
        })
        .map_err(|e| e.to_string())?;
    let mut out = Vec::new();
    for item in rows {
        let entry = item.map_err(|e| e.to_string())?;
        if Path::new(&entry.path).exists() {
            out.push(entry);
        }
    }
    Ok(out)
}

pub fn record_opened_file(conn: &Connection, path: &str, name: &str, kind: &str) -> Result<OpenedFile, String> {
    let now = now_iso();
    conn.execute(
        "INSERT INTO opened_files (path, name, kind, last_opened_at)
         VALUES (?1, ?2, ?3, ?4)
         ON CONFLICT(path) DO UPDATE SET name = excluded.name, kind = excluded.kind, last_opened_at = excluded.last_opened_at",
        params![path, name, kind, now],
    )
    .map_err(|e| e.to_string())?;
    Ok(OpenedFile {
        path: path.to_string(),
        name: name.to_string(),
        kind: kind.to_string(),
        last_opened_at: now,
    })
}

pub fn remove_opened_file(conn: &Connection, path: &str) -> Result<(), String> {
    conn.execute("DELETE FROM opened_files WHERE path = ?1", params![path])
        .map_err(|e| e.to_string())?;
    Ok(())
}

// ---------------------------------------------------------------------------
// Offline Spatial Canvas CRUD
// ---------------------------------------------------------------------------

fn decode_base64_bytes(input: &str) -> Result<Vec<u8>, String> {
    let mut out = Vec::with_capacity(input.len() * 3 / 4);
    let mut buf: u32 = 0;
    let mut bits: u8 = 0;
    for b in input.bytes() {
        let val = match b {
            b'A'..=b'Z' => b - b'A',
            b'a'..=b'z' => b - b'a' + 26,
            b'0'..=b'9' => b - b'0' + 52,
            b'+' => 62,
            b'/' => 63,
            b'=' | b'\r' | b'\n' | b' ' | b'\t' => continue,
            _ => return Err("Invalid base64 image payload".to_string()),
        };
        buf = (buf << 6) | (val as u32);
        bits += 6;
        if bits >= 8 {
            bits -= 8;
            out.push(((buf >> bits) & 0xFF) as u8);
        }
    }
    Ok(out)
}

pub fn save_note_asset_to_vault(
    vault_path: &Path,
    source_image_path: Option<&str>,
    image_data_url: Option<&str>,
) -> Result<(String, String), String> {
    const MAX_NOTE_IMAGE_BYTES: u64 = 15 * 1024 * 1024;
    let assets_dir = vault_path.join(".phour").join("note-assets");

    if let Some(src) = source_image_path {
        let src_path = Path::new(src);
        if !src_path.is_file() {
            return Err("Selected image file does not exist".to_string());
        }
        let meta = fs::metadata(src_path).map_err(|e| e.to_string())?;
        if meta.len() > MAX_NOTE_IMAGE_BYTES {
            return Err("Image is larger than 15 MB".to_string());
        }
        fs::create_dir_all(&assets_dir).map_err(|e| e.to_string())?;
        let ext = src_path
            .extension()
            .and_then(|e| e.to_str())
            .map(|e| e.to_ascii_lowercase())
            .filter(|e| matches!(e.as_str(), "png" | "jpg" | "jpeg" | "webp" | "gif" | "svg"))
            .unwrap_or_else(|| "png".to_string());
        let file_name = format!("{}.{}", Uuid::new_v4(), ext);
        let dest = assets_dir.join(&file_name);
        fs::copy(src_path, &dest).map_err(|e| format!("Failed copying image into vault: {}", e))?;
        let rel = format!(".phour/note-assets/{}", file_name);
        return Ok((rel, dest.to_string_lossy().to_string()));
    }

    if let Some(data_url) = image_data_url {
        let (header, payload) = data_url
            .split_once(',')
            .ok_or_else(|| "Invalid image data URL".to_string())?;
        let ext = if header.contains("image/jpeg") || header.contains("image/jpg") {
            "jpg"
        } else if header.contains("image/webp") {
            "webp"
        } else if header.contains("image/gif") {
            "gif"
        } else if header.contains("image/svg") {
            "svg"
        } else {
            "png"
        };
        let bytes = decode_base64_bytes(payload)?;
        if bytes.is_empty() {
            return Err("Empty image payload".to_string());
        }
        if bytes.len() as u64 > MAX_NOTE_IMAGE_BYTES {
            return Err("Image is larger than 15 MB".to_string());
        }
        fs::create_dir_all(&assets_dir).map_err(|e| e.to_string())?;
        let file_name = format!("{}.{}", Uuid::new_v4(), ext);
        let dest = assets_dir.join(&file_name);
        fs::write(&dest, bytes).map_err(|e| format!("Failed writing note image: {}", e))?;
        let rel = format!(".phour/note-assets/{}", file_name);
        return Ok((rel, dest.to_string_lossy().to_string()));
    }

    Err("Provide an image file or data URL".to_string())
}

pub fn resolve_note_asset_path(vault_path: &Path, relative_path: &str) -> Result<PathBuf, String> {
    let normalized = relative_path.trim().replace('\\', "/");
    let file_name = normalized
        .strip_prefix(".phour/note-assets/")
        .ok_or_else(|| "Invalid note asset path".to_string())?;
    if file_name.is_empty()
        || file_name.contains('/')
        || file_name.contains('\\')
        || file_name.contains("..")
    {
        return Err("Unsafe note asset path".to_string());
    }
    let assets_dir = vault_path.join(".phour").join("note-assets");
    let candidate = assets_dir.join(file_name);
    if !candidate.is_file() {
        return Err("Note asset file not found".to_string());
    }
    Ok(candidate)
}

fn save_canvas_image_to_vault(
    vault_path: &Path,
    source_image_path: Option<&str>,
    image_data_url: Option<&str>,
) -> Result<Option<String>, String> {
    let assets_dir = vault_path.join(".phour").join("canvas-assets");

    if let Some(src) = source_image_path {
        let src_path = Path::new(src);
        if !src_path.is_file() {
            return Err("Selected image file does not exist".to_string());
        }
        fs::create_dir_all(&assets_dir).map_err(|e| e.to_string())?;
        let ext = src_path
            .extension()
            .and_then(|e| e.to_str())
            .map(|e| e.to_ascii_lowercase())
            .filter(|e| matches!(e.as_str(), "png" | "jpg" | "jpeg" | "webp" | "gif" | "svg"))
            .unwrap_or_else(|| "png".to_string());
        let dest = assets_dir.join(format!("{}.{}", Uuid::new_v4(), ext));
        fs::copy(src_path, &dest).map_err(|e| format!("Failed copying image into vault: {}", e))?;
        return Ok(Some(dest.to_string_lossy().to_string()));
    }

    if let Some(data_url) = image_data_url {
        let (header, payload) = data_url
            .split_once(',')
            .ok_or_else(|| "Invalid image data URL".to_string())?;
        let ext = if header.contains("image/jpeg") || header.contains("image/jpg") {
            "jpg"
        } else if header.contains("image/webp") {
            "webp"
        } else if header.contains("image/gif") {
            "gif"
        } else if header.contains("image/svg") {
            "svg"
        } else {
            "png"
        };
        let bytes = decode_base64_bytes(payload)?;
        if bytes.is_empty() {
            return Err("Empty image payload".to_string());
        }
        fs::create_dir_all(&assets_dir).map_err(|e| e.to_string())?;
        let dest = assets_dir.join(format!("{}.{}", Uuid::new_v4(), ext));
        fs::write(&dest, bytes).map_err(|e| format!("Failed writing canvas image: {}", e))?;
        return Ok(Some(dest.to_string_lossy().to_string()));
    }

    Ok(None)
}

fn normalize_canvas_kind(raw: Option<&str>, has_image: bool, has_note: bool) -> String {
    match raw.map(|s| s.trim().to_ascii_lowercase()).as_deref() {
        Some("frame") => "frame".to_string(),
        Some("note") => "note".to_string(),
        Some("image") => "image".to_string(),
        Some("card") => "card".to_string(),
        _ => {
            if has_image {
                "image".to_string()
            } else if has_note {
                "note".to_string()
            } else {
                "card".to_string()
            }
        }
    }
}

fn normalize_edge_side(raw: Option<&str>, fallback: &str) -> String {
    match raw.map(|s| s.trim().to_ascii_lowercase()).as_deref() {
        Some("top") => "top".to_string(),
        Some("right") => "right".to_string(),
        Some("bottom") => "bottom".to_string(),
        Some("left") => "left".to_string(),
        _ => fallback.to_string(),
    }
}

pub fn list_canvas_cards(conn: &Connection) -> Result<Vec<CanvasCard>, String> {
    let mut stmt = conn
        .prepare(
            "SELECT id, COALESCE(kind, 'card'), title, content, color, x, y, width, height, image_path, linked_note_id, updated_at
             FROM canvas_cards ORDER BY updated_at ASC",
        )
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map([], |r| {
            let image_path: Option<String> = r.get(9)?;
            let linked_note_id: Option<String> = r.get(10)?;
            let raw_kind: String = r.get(1)?;
            let kind = normalize_canvas_kind(Some(&raw_kind), image_path.is_some(), linked_note_id.is_some());
            Ok(CanvasCard {
                id: r.get(0)?,
                kind,
                title: r.get(2)?,
                content: r.get(3)?,
                color: r.get(4)?,
                x: r.get(5)?,
                y: r.get(6)?,
                width: r.get(7)?,
                height: r.get(8)?,
                image_path,
                linked_note_id,
                updated_at: r.get(11)?,
            })
        })
        .map_err(|e| e.to_string())?;
    let mut out = Vec::new();
    for row in rows {
        out.push(row.map_err(|e| e.to_string())?);
    }
    Ok(out)
}

pub fn create_canvas_card(
    conn: &Connection,
    vault_path: &Path,
    input: CreateCanvasCardInput,
) -> Result<CanvasCard, String> {
    let id = Uuid::new_v4().to_string();
    let now = now_iso();
    let saved_image = save_canvas_image_to_vault(
        vault_path,
        input.source_image_path.as_deref(),
        input.image_data_url.as_deref(),
    )?;
    let linked_note_id = input
        .linked_note_id
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty());
    let kind = normalize_canvas_kind(
        input.kind.as_deref(),
        saved_image.is_some(),
        linked_note_id.is_some(),
    );
    let default_title = match kind.as_str() {
        "image" => "Image",
        "frame" => "Group Frame",
        "note" => "Linked Note",
        _ => "New card",
    };
    let (default_w, default_h) = match kind.as_str() {
        "frame" => (528.0, 360.0),
        "image" => (312.0, 264.0),
        "note" => (312.0, 240.0),
        _ => (260.0, 180.0),
    };
    let card = CanvasCard {
        id: id.clone(),
        kind,
        title: input.title.unwrap_or_else(|| default_title.to_string()),
        content: input.content.unwrap_or_default(),
        color: input.color.unwrap_or_else(|| "default".to_string()),
        x: input.x,
        y: input.y,
        width: input.width.unwrap_or(default_w),
        height: input.height.unwrap_or(default_h),
        image_path: saved_image,
        linked_note_id,
        updated_at: now.clone(),
    };
    conn.execute(
        "INSERT INTO canvas_cards (id, kind, title, content, color, x, y, width, height, image_path, linked_note_id, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12)",
        params![
            card.id,
            card.kind,
            card.title,
            card.content,
            card.color,
            card.x,
            card.y,
            card.width,
            card.height,
            card.image_path,
            card.linked_note_id,
            card.updated_at
        ],
    )
    .map_err(|e| e.to_string())?;
    Ok(card)
}

pub fn update_canvas_card(
    conn: &Connection,
    vault_path: &Path,
    input: UpdateCanvasCardInput,
) -> Result<CanvasCard, String> {
    let existing = conn
        .query_row(
            "SELECT id, COALESCE(kind, 'card'), title, content, color, x, y, width, height, image_path, linked_note_id, updated_at
             FROM canvas_cards WHERE id = ?1",
            params![input.id],
            |r| {
                Ok(CanvasCard {
                    id: r.get(0)?,
                    kind: r.get(1)?,
                    title: r.get(2)?,
                    content: r.get(3)?,
                    color: r.get(4)?,
                    x: r.get(5)?,
                    y: r.get(6)?,
                    width: r.get(7)?,
                    height: r.get(8)?,
                    image_path: r.get(9)?,
                    linked_note_id: r.get(10)?,
                    updated_at: r.get(11)?,
                })
            },
        )
        .optional()
        .map_err(|e| e.to_string())?
        .ok_or_else(|| "Canvas card not found".to_string())?;

    let replaced_image = save_canvas_image_to_vault(
        vault_path,
        input.source_image_path.as_deref(),
        input.image_data_url.as_deref(),
    )?;

    let next_image = replaced_image.or(existing.image_path);
    let next_linked_note = match input.linked_note_id {
        Some(v) if v.trim().is_empty() => None,
        Some(v) => Some(v.trim().to_string()),
        None => existing.linked_note_id,
    };
    let next_kind = normalize_canvas_kind(
        input.kind.as_deref().or(Some(existing.kind.as_str())),
        next_image.is_some(),
        next_linked_note.is_some(),
    );

    let updated = CanvasCard {
        id: existing.id,
        kind: next_kind,
        title: input.title.unwrap_or(existing.title),
        content: input.content.unwrap_or(existing.content),
        color: input.color.unwrap_or(existing.color),
        x: input.x.unwrap_or(existing.x),
        y: input.y.unwrap_or(existing.y),
        width: input.width.unwrap_or(existing.width),
        height: input.height.unwrap_or(existing.height),
        image_path: next_image,
        linked_note_id: next_linked_note,
        updated_at: now_iso(),
    };
    conn.execute(
        "UPDATE canvas_cards
         SET kind = ?2, title = ?3, content = ?4, color = ?5, x = ?6, y = ?7, width = ?8, height = ?9, image_path = ?10, linked_note_id = ?11, updated_at = ?12
         WHERE id = ?1",
        params![
            updated.id,
            updated.kind,
            updated.title,
            updated.content,
            updated.color,
            updated.x,
            updated.y,
            updated.width,
            updated.height,
            updated.image_path,
            updated.linked_note_id,
            updated.updated_at
        ],
    )
    .map_err(|e| e.to_string())?;
    Ok(updated)
}

pub fn delete_canvas_card(conn: &Connection, vault_path: &Path, id: &str) -> Result<(), String> {
    let image_path: Option<String> = conn
        .query_row(
            "SELECT image_path FROM canvas_cards WHERE id = ?1",
            params![id],
            |r| r.get(0),
        )
        .optional()
        .map_err(|e| e.to_string())?
        .flatten();

    conn.execute("DELETE FROM canvas_cards WHERE id = ?1", params![id])
        .map_err(|e| e.to_string())?;
    conn.execute(
        "DELETE FROM canvas_edges WHERE from_card_id = ?1 OR to_card_id = ?1",
        params![id],
    )
    .map_err(|e| e.to_string())?;

    // Only clean up Phour's own copied vault asset — never touch external PC files
    if let Some(img) = image_path {
        let assets_dir = vault_path.join(".phour").join("canvas-assets");
        let img_path = Path::new(&img);
        if img_path.starts_with(&assets_dir) && img_path.is_file() {
            let _ = fs::remove_file(img_path);
        }
    }
    Ok(())
}

pub fn list_canvas_edges(conn: &Connection) -> Result<Vec<CanvasEdge>, String> {
    let mut stmt = conn
        .prepare(
            "SELECT id, from_card_id, to_card_id, from_side, to_side, label, color, updated_at
             FROM canvas_edges ORDER BY updated_at ASC",
        )
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map([], |r| {
            Ok(CanvasEdge {
                id: r.get(0)?,
                from_card_id: r.get(1)?,
                to_card_id: r.get(2)?,
                from_side: r.get(3)?,
                to_side: r.get(4)?,
                label: r.get(5)?,
                color: r.get(6)?,
                updated_at: r.get(7)?,
            })
        })
        .map_err(|e| e.to_string())?;
    let mut out = Vec::new();
    for row in rows {
        out.push(row.map_err(|e| e.to_string())?);
    }
    Ok(out)
}

pub fn create_canvas_edge(
    conn: &Connection,
    input: CreateCanvasEdgeInput,
) -> Result<CanvasEdge, String> {
    if input.from_card_id.trim().is_empty() || input.to_card_id.trim().is_empty() {
        return Err("Edge endpoints cannot be empty".to_string());
    }
    if input.from_card_id == input.to_card_id {
        return Err("Cannot connect a card to itself".to_string());
    }
    let id = Uuid::new_v4().to_string();
    let now = now_iso();
    let edge = CanvasEdge {
        id: id.clone(),
        from_card_id: input.from_card_id,
        to_card_id: input.to_card_id,
        from_side: normalize_edge_side(input.from_side.as_deref(), "right"),
        to_side: normalize_edge_side(input.to_side.as_deref(), "left"),
        label: input.label.unwrap_or_default().trim().to_string(),
        color: input.color.unwrap_or_else(|| "default".to_string()),
        updated_at: now,
    };
    conn.execute(
        "INSERT INTO canvas_edges (id, from_card_id, to_card_id, from_side, to_side, label, color, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
        params![
            edge.id,
            edge.from_card_id,
            edge.to_card_id,
            edge.from_side,
            edge.to_side,
            edge.label,
            edge.color,
            edge.updated_at
        ],
    )
    .map_err(|e| e.to_string())?;
    Ok(edge)
}

pub fn update_canvas_edge(
    conn: &Connection,
    input: UpdateCanvasEdgeInput,
) -> Result<CanvasEdge, String> {
    let existing = conn
        .query_row(
            "SELECT id, from_card_id, to_card_id, from_side, to_side, label, color, updated_at
             FROM canvas_edges WHERE id = ?1",
            params![input.id],
            |r| {
                Ok(CanvasEdge {
                    id: r.get(0)?,
                    from_card_id: r.get(1)?,
                    to_card_id: r.get(2)?,
                    from_side: r.get(3)?,
                    to_side: r.get(4)?,
                    label: r.get(5)?,
                    color: r.get(6)?,
                    updated_at: r.get(7)?,
                })
            },
        )
        .optional()
        .map_err(|e| e.to_string())?
        .ok_or_else(|| "Canvas edge not found".to_string())?;

    let updated = CanvasEdge {
        id: existing.id,
        from_card_id: existing.from_card_id,
        to_card_id: existing.to_card_id,
        from_side: input
            .from_side
            .as_deref()
            .map(|s| normalize_edge_side(Some(s), &existing.from_side))
            .unwrap_or(existing.from_side),
        to_side: input
            .to_side
            .as_deref()
            .map(|s| normalize_edge_side(Some(s), &existing.to_side))
            .unwrap_or(existing.to_side),
        label: input
            .label
            .map(|s| s.trim().to_string())
            .unwrap_or(existing.label),
        color: input.color.unwrap_or(existing.color),
        updated_at: now_iso(),
    };
    conn.execute(
        "UPDATE canvas_edges
         SET from_side = ?2, to_side = ?3, label = ?4, color = ?5, updated_at = ?6
         WHERE id = ?1",
        params![
            updated.id,
            updated.from_side,
            updated.to_side,
            updated.label,
            updated.color,
            updated.updated_at
        ],
    )
    .map_err(|e| e.to_string())?;
    Ok(updated)
}

pub fn delete_canvas_edge(conn: &Connection, id: &str) -> Result<(), String> {
    conn.execute("DELETE FROM canvas_edges WHERE id = ?1", params![id])
        .map_err(|e| e.to_string())?;
    Ok(())
}

// ---------------------------------------------------------------------------
// Vault Trash Restore & 1-Click Local ZIP Backup
// ---------------------------------------------------------------------------

/// Strip Notion's 32-char hex export UUID suffix (e.g. "Roadmap 9a8b7c6d5e4f3a2b1c0d9e8f7a6b5c4d" -> "Roadmap").
pub fn clean_imported_note_title(stem: &str) -> String {
    let trimmed = stem.trim();
    if trimmed.len() > 33 {
        let split_idx = trimmed.len() - 32;
        if trimmed.as_bytes()[split_idx - 1] == b' ' {
            let tail = &trimmed[split_idx..];
            if tail.bytes().all(|b| b.is_ascii_hexdigit()) {
                let prefix = trimmed[..split_idx - 1].trim();
                if !prefix.is_empty() {
                    return prefix.to_string();
                }
            }
        }
    }
    if trimmed.is_empty() {
        "Imported note".to_string()
    } else {
        trimmed.to_string()
    }
}

/// Safely import an Obsidian vault or Notion Markdown export folder into the active Phour vault.
/// Read-only on the source directory: never modifies or deletes any files in `source_dir`.
pub fn import_markdown_vault(
    conn: &Connection,
    vault_path: &Path,
    source_dir: &Path,
    target_folder: Option<&str>,
) -> Result<VaultImportSummary, String> {
    const MAX_NOTES: usize = 500;
    const MAX_NOTE_BYTES: u64 = 5 * 1024 * 1024;
    const SKIP_DIRS: &[&str] = &[".obsidian", ".trash", ".git", ".phour", "node_modules", "target"];

    if !source_dir.is_dir() {
        return Err("Selected import folder does not exist.".to_string());
    }

    let root_folder = target_folder
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(|s| s.to_string())
        .unwrap_or_else(|| {
            source_dir
                .file_name()
                .and_then(|n| n.to_str())
                .map(|s| format!("Import/{}", clean_imported_note_title(s)))
                .unwrap_or_else(|| "Imports".to_string())
        });

    let mut imported_notes = 0usize;
    let mut imported_assets = 0usize;
    let mut skipped_files = 0usize;
    let mut stack: Vec<(PathBuf, String, usize)> = vec![(source_dir.to_path_buf(), String::new(), 0)];

    while let Some((dir, rel_folder, depth)) = stack.pop() {
        if imported_notes >= MAX_NOTES {
            break;
        }
        let rd = match fs::read_dir(&dir) {
            Ok(r) => r,
            Err(_) => continue,
        };
        for item in rd.flatten() {
            if imported_notes >= MAX_NOTES {
                break;
            }
            let path = item.path();
            let name = item.file_name().to_string_lossy().to_string();
            if name.starts_with('.') {
                continue;
            }
            let meta = match item.metadata() {
                Ok(m) => m,
                Err(_) => continue,
            };
            if meta.file_type().is_symlink() {
                continue;
            }
            if meta.is_dir() {
                let lower = name.to_ascii_lowercase();
                if SKIP_DIRS.iter().any(|s| *s == lower) || depth >= 8 {
                    continue;
                }
                let sub_rel = if rel_folder.is_empty() {
                    clean_imported_note_title(&name)
                } else {
                    format!("{}/{}", rel_folder, clean_imported_note_title(&name))
                };
                stack.push((path, sub_rel, depth + 1));
                continue;
            }

            let ext = path
                .extension()
                .and_then(|e| e.to_str())
                .unwrap_or("")
                .to_ascii_lowercase();

            if matches!(ext.as_str(), "png" | "jpg" | "jpeg" | "webp" | "gif" | "svg") {
                if save_note_asset_to_vault(vault_path, path.to_str(), None).is_ok() {
                    imported_assets += 1;
                }
                continue;
            }

            if ext != "md" && ext != "markdown" && ext != "txt" {
                skipped_files += 1;
                continue;
            }
            if meta.len() > MAX_NOTE_BYTES {
                skipped_files += 1;
                continue;
            }

            let content = match fs::read_to_string(&path) {
                Ok(c) => c,
                Err(_) => {
                    skipped_files += 1;
                    continue;
                }
            };
            let stem = path.file_stem().and_then(|s| s.to_str()).unwrap_or("Imported note");
            let title = clean_imported_note_title(stem);
            let folder = if rel_folder.is_empty() {
                root_folder.clone()
            } else {
                format!("{}/{}", root_folder, rel_folder)
            };
            let note_ext = if ext == "txt" { "txt" } else { "md" };

            if create_note(
                conn,
                vault_path,
                CreateNoteInput {
                    title,
                    content: Some(content),
                    extension: Some(note_ext.to_string()),
                    color: Some("default".to_string()),
                    folder: Some(folder),
                    pinned: Some(false),
                    is_sticky: Some(false),
                },
            )
            .is_ok()
            {
                imported_notes += 1;
            } else {
                skipped_files += 1;
            }
        }
    }

    Ok(VaultImportSummary {
        imported_notes,
        imported_assets,
        skipped_files,
        target_folder: root_folder,
    })
}

pub fn list_trashed_notes(vault_path: &Path) -> Result<Vec<TrashedNote>, String> {
    let trash_dir = vault_path.join(".phour").join("trash");
    if !trash_dir.exists() {
        return Ok(Vec::new());
    }
    let mut items = Vec::new();
    let entries = fs::read_dir(&trash_dir).map_err(|e| e.to_string())?;
    for entry in entries.flatten() {
        let path = entry.path();
        if !path.is_file() {
            continue;
        }
        let ext = path
            .extension()
            .and_then(|e| e.to_str())
            .map(|e| e.to_ascii_lowercase())
            .unwrap_or_default();
        if !matches!(ext.as_str(), "md" | "txt") {
            continue;
        }
        let file_name = path
            .file_name()
            .and_then(|n| n.to_str())
            .unwrap_or_default()
            .to_string();
        let meta = fs::metadata(&path).ok();
        let size = meta.as_ref().map(|m| m.len()).unwrap_or(0);
        let modified_at = meta
            .and_then(|m| m.modified().ok())
            .map(|t| chrono::DateTime::<Utc>::from(t).to_rfc3339());
        items.push(TrashedNote {
            file_name,
            file_path: path.to_string_lossy().to_string(),
            size,
            modified_at,
        });
    }
    items.sort_by(|a, b| b.modified_at.cmp(&a.modified_at));
    Ok(items)
}

pub fn restore_trashed_note(
    conn: &Connection,
    vault_path: &Path,
    file_name: &str,
) -> Result<NoteItem, String> {
    let clean = file_name.trim();
    if clean.is_empty()
        || clean.contains("..")
        || clean.contains('/')
        || clean.contains('\\')
    {
        return Err("Invalid trash file name.".to_string());
    }
    let trash_path = vault_path.join(".phour").join("trash").join(clean);
    if !trash_path.exists() {
        return Err("Trashed note not found.".to_string());
    }
    let content = fs::read_to_string(&trash_path)
        .map_err(|e| format!("Failed reading trashed note: {}", e))?;
    let raw_stem = Path::new(clean)
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("Restored note");
    // Strip the 8-hex-char trash prefix (e.g. "a1b2c3d4-My Note" -> "My Note")
    let stem = if raw_stem.len() > 9
        && raw_stem.as_bytes()[8] == b'-'
        && raw_stem[..8].bytes().all(|b| b.is_ascii_hexdigit())
    {
        raw_stem[9..].to_string()
    } else {
        raw_stem.to_string()
    };
    let ext = Path::new(clean)
        .extension()
        .and_then(|e| e.to_str())
        .map(|e| e.to_ascii_lowercase())
        .filter(|e| e == "md" || e == "txt")
        .unwrap_or_else(|| "md".to_string());

    let restored = create_note(
        conn,
        vault_path,
        CreateNoteInput {
            title: stem,
            content: Some(content),
            extension: Some(ext),
            color: Some("default".to_string()),
            folder: Some(String::new()),
            pinned: Some(false),
            is_sticky: Some(false),
        },
    )?;

    let _ = fs::remove_file(&trash_path);
    Ok(restored)
}

fn add_dir_to_zip<W: std::io::Write + std::io::Seek>(
    zip: &mut zip::ZipWriter<W>,
    base_dir: &Path,
    current_dir: &Path,
    prefix: &str,
    options: zip::write::SimpleFileOptions,
) -> Result<(), String> {
    if !current_dir.exists() {
        return Ok(());
    }
    for entry in fs::read_dir(current_dir).map_err(|e| e.to_string())?.flatten() {
        let path = entry.path();
        let rel = path
            .strip_prefix(base_dir)
            .map_err(|e| e.to_string())?
            .to_string_lossy()
            .replace('\\', "/");
        let zip_name = if prefix.is_empty() {
            rel
        } else {
            format!("{}/{}", prefix, rel)
        };
        if path.is_dir() {
            add_dir_to_zip(zip, base_dir, &path, prefix, options)?;
        } else if path.is_file() {
            if let Ok(bytes) = fs::read(&path) {
                zip.start_file(zip_name, options)
                    .map_err(|e| e.to_string())?;
                std::io::Write::write_all(zip, &bytes).map_err(|e| e.to_string())?;
            }
        }
    }
    Ok(())
}

pub fn export_workspace_backup_zip(
    vault_path: &Path,
    workspace_name: &str,
    dest_dir: &Path,
) -> Result<String, String> {
    if !dest_dir.exists() {
        fs::create_dir_all(dest_dir)
            .map_err(|e| format!("Failed creating destination folder: {}", e))?;
    }
    let safe_ws = sanitize_filename(workspace_name).replace(' ', "-");
    let stamp = Utc::now().format("%Y%m%d-%H%M%S");
    let zip_path = dest_dir.join(format!("Phour-{}-backup-{}.zip", safe_ws, stamp));
    let file = fs::File::create(&zip_path)
        .map_err(|e| format!("Failed creating backup zip file: {}", e))?;
    let mut zip = zip::ZipWriter::new(file);
    let options = zip::write::SimpleFileOptions::default()
        .compression_method(zip::CompressionMethod::Deflated);

    add_dir_to_zip(&mut zip, &vault_path.join("notes"), &vault_path.join("notes"), "notes", options)?;
    add_dir_to_zip(&mut zip, &vault_path.join("stickies"), &vault_path.join("stickies"), "stickies", options)?;
    let canvas_assets = vault_path.join(".phour").join("canvas-assets");
    add_dir_to_zip(&mut zip, &canvas_assets, &canvas_assets, ".phour/canvas-assets", options)?;
    let note_assets = vault_path.join(".phour").join("note-assets");
    add_dir_to_zip(&mut zip, &note_assets, &note_assets, ".phour/note-assets", options)?;

    let db_path = vault_path.join(".phour").join("phour.db");
    if db_path.exists() {
        // Flush SQLite WAL into the main database file so the ZIP snapshot is complete and consistent.
        if let Ok(conn) = open_profile_db(vault_path) {
            let _ = conn.execute_batch("PRAGMA wal_checkpoint(TRUNCATE);");
        }
        if let Ok(bytes) = fs::read(&db_path) {
            zip.start_file(".phour/phour.db", options)
                .map_err(|e| e.to_string())?;
            std::io::Write::write_all(&mut zip, &bytes).map_err(|e| e.to_string())?;
        }
    }

    for ext in ["png", "jpg", "jpeg", "webp", "gif"] {
        let cover = vault_path.join(".phour").join(format!("cover.{}", ext));
        if cover.exists() {
            if let Ok(bytes) = fs::read(&cover) {
                zip.start_file(format!(".phour/cover.{}", ext), options)
                    .map_err(|e| e.to_string())?;
                std::io::Write::write_all(&mut zip, &bytes).map_err(|e| e.to_string())?;
            }
        }
    }

    zip.finish().map_err(|e| e.to_string())?;
    Ok(zip_path.to_string_lossy().to_string())
}

pub fn export_workspace_markdown(
    conn: &Connection,
    vault_path: &Path,
    workspace_name: &str,
    dest_dir: &Path,
) -> Result<String, String> {
    if !dest_dir.exists() {
        fs::create_dir_all(dest_dir)
            .map_err(|e| format!("Failed creating destination folder: {}", e))?;
    }
    let tasks = list_tasks(conn)?;
    let habits = list_habits(conn)?;
    let notes = list_notes(conn, vault_path)?;
    let sessions = list_focus_sessions(conn)?;

    let mut md = String::new();
    md.push_str(&format!("# {} — Phour Export\n\n", workspace_name));
    md.push_str(&format!("Exported: {}\n\n", now_iso()));

    md.push_str("## Tasks\n\n");
    if tasks.is_empty() {
        md.push_str("_No tasks._\n\n");
    } else {
        for t in &tasks {
            if t.archived {
                continue;
            }
            let box_mark = if t.completed { "x" } else { " " };
            let due = t
                .due_date
                .as_deref()
                .map(|d| format!(" (due {})", d))
                .unwrap_or_default();
            md.push_str(&format!("- [{}] **{}** [{}]{}\n", box_mark, t.title, t.priority, due));
        }
        md.push('\n');
    }

    md.push_str("## Habits\n\n");
    if habits.is_empty() {
        md.push_str("_No habits._\n\n");
    } else {
        for h in &habits {
            md.push_str(&format!("- **{}** ({}) — {}d streak\n", h.title, h.frequency, h.streak));
        }
        md.push('\n');
    }

    let total_mins: i64 = sessions.iter().map(|s| s.duration).sum::<i64>() / 60;
    md.push_str(&format!("## Focus Sessions\n\nTotal logged: **{} minutes** across {} session(s).\n\n", total_mins, sessions.len()));

    md.push_str("## Notes\n\n");
    if notes.is_empty() {
        md.push_str("_No notes._\n");
    } else {
        for n in &notes {
            md.push_str(&format!("### {}\n\n{}\n\n---\n\n", n.title, n.content.trim()));
        }
    }

    let safe_ws = sanitize_filename(workspace_name).replace(' ', "-");
    let stamp = Utc::now().format("%Y%m%d-%H%M%S");
    let out_path = dest_dir.join(format!("Phour-{}-export-{}.md", safe_ws, stamp));
    fs::write(&out_path, md).map_err(|e| format!("Failed writing Markdown export: {}", e))?;
    Ok(out_path.to_string_lossy().to_string())
}

fn sanitize_filename(name: &str) -> String {
    let cleaned: String = name
        .chars()
        .map(|c| match c {
            '<' | '>' | ':' | '"' | '/' | '\\' | '|' | '?' | '*' => '-',
            _ => c,
        })
        .collect();
    let trimmed = cleaned.trim().trim_matches('.');
    if trimmed.is_empty() {
        return "Untitled".to_string();
    }
    let upper = trimmed.to_ascii_uppercase();
    let is_win_reserved = matches!(
        upper.as_str(),
        "CON" | "PRN" | "AUX" | "NUL"
            | "COM1" | "COM2" | "COM3" | "COM4" | "COM5" | "COM6" | "COM7" | "COM8" | "COM9"
            | "LPT1" | "LPT2" | "LPT3" | "LPT4" | "LPT5" | "LPT6" | "LPT7" | "LPT8" | "LPT9"
    );
    if is_win_reserved {
        format!("{}-note", trimmed)
    } else {
        trimmed.to_string()
    }
}

fn build_excerpt(content: &str) -> String {
    let line = content
        .lines()
        .map(|l| l.trim().trim_start_matches('#').trim_start_matches('-').trim())
        .find(|l| !l.is_empty())
        .unwrap_or("Empty note");
    if line.chars().count() > 120 {
        let short: String = line.chars().take(117).collect();
        format!("{}...", short)
    } else {
        line.to_string()
    }
}

// ---------------------------------------------------------------------------
// 1-Click Full Vault .zip Backup & Safe Restore (v2.2.0)
// ---------------------------------------------------------------------------

fn add_vault_dir_to_backup_zip<W: std::io::Write + std::io::Seek>(
    zip: &mut zip::ZipWriter<W>,
    base_dir: &Path,
    dir: &Path,
    options: zip::write::SimpleFileOptions,
    file_count: &mut usize,
    total_bytes: &mut u64,
) -> Result<(), String> {
    use std::io::Write;
    if !dir.is_dir() {
        return Ok(());
    }
    let entries = fs::read_dir(dir).map_err(|e| e.to_string())?;
    for entry in entries.flatten() {
        let path = entry.path();
        let name = entry.file_name();
        let name_str = name.to_string_lossy();
        if name_str == ".trash" || name_str.ends_with("-wal") || name_str.ends_with("-shm") {
            continue;
        }
        if path.is_dir() {
            add_vault_dir_to_backup_zip(zip, base_dir, &path, options, file_count, total_bytes)?;
        } else if path.is_file() {
            let rel = path
                .strip_prefix(base_dir)
                .map_err(|e| e.to_string())?
                .to_string_lossy()
                .replace('\\', "/");
            let data = fs::read(&path).map_err(|e| format!("Failed reading {}: {}", rel, e))?;
            zip.start_file(&rel, options).map_err(|e| e.to_string())?;
            zip.write_all(&data).map_err(|e| e.to_string())?;
            *file_count += 1;
            *total_bytes += data.len() as u64;
        }
    }
    Ok(())
}

pub fn export_vault_backup_zip(
    vault_path: &Path,
    dest_zip: &Path,
) -> Result<VaultBackupResult, String> {
    use std::io::Write;
    if let Ok(conn) = open_profile_db(vault_path) {
        let _ = conn.execute_batch("PRAGMA wal_checkpoint(TRUNCATE);");
    }

    if let Some(parent) = dest_zip.parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    let file = fs::File::create(dest_zip)
        .map_err(|e| format!("Could not create backup archive: {}", e))?;
    let mut zip = zip::ZipWriter::new(file);
    let options = zip::write::SimpleFileOptions::default()
        .compression_method(zip::CompressionMethod::Deflated);

    let mut file_count = 0usize;
    let mut total_bytes = 0u64;

    let db_path = vault_path.join("phour.db");
    if db_path.is_file() {
        let data = fs::read(&db_path).map_err(|e| format!("Failed reading phour.db: {}", e))?;
        zip.start_file("phour.db", options).map_err(|e| e.to_string())?;
        zip.write_all(&data).map_err(|e| e.to_string())?;
        file_count += 1;
        total_bytes += data.len() as u64;
    }

    for sub in ["notes", "stickies", "canvas_assets", ".phour"] {
        let dir = vault_path.join(sub);
        if dir.is_dir() {
            add_vault_dir_to_backup_zip(&mut zip, vault_path, &dir, options, &mut file_count, &mut total_bytes)?;
        }
    }

    zip.finish().map_err(|e| e.to_string())?;
    Ok(VaultBackupResult {
        zip_path: dest_zip.to_string_lossy().to_string(),
        file_count,
        total_bytes,
    })
}

pub fn restore_vault_backup_zip(
    state: &mut ProfilesState,
    zip_path: &Path,
    workspace_name: Option<String>,
) -> Result<Profile, String> {
    if !zip_path.is_file() {
        return Err("Backup .zip file does not exist.".to_string());
    }
    let file = fs::File::open(zip_path).map_err(|e| format!("Could not open backup .zip: {}", e))?;
    let mut archive = zip::ZipArchive::new(file)
        .map_err(|e| format!("Not a valid Phour backup .zip archive: {}", e))?;

    if archive.is_empty() || archive.len() > 5000 {
        return Err("Backup archive is empty or exceeds the 5,000-file safety limit.".to_string());
    }

    let mut has_phour_content = false;
    for i in 0..archive.len() {
        if let Ok(entry) = archive.by_index(i) {
            if let Some(enclosed) = entry.enclosed_name() {
                let s = enclosed.to_string_lossy().replace('\\', "/");
                if s == "phour.db" || s == ".phour/phour.db" || s.starts_with("notes/") {
                    has_phour_content = true;
                    break;
                }
            }
        }
    }
    if !has_phour_content {
        return Err("This .zip does not appear to be a Phour vault backup (missing phour.db or notes/).".to_string());
    }

    let raw_name = workspace_name
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| {
            zip_path
                .file_stem()
                .and_then(|s| s.to_str())
                .map(|s| format!("Restored {}", s))
                .unwrap_or_else(|| "Restored Vault".to_string())
        });

    let safe_slug = sanitize_filename(&raw_name);
    let root = default_phour_root();
    let mut dest_vault = root.join(&safe_slug);
    let mut counter = 2usize;
    while dest_vault.exists() {
        dest_vault = root.join(format!("{} {}", safe_slug, counter));
        counter += 1;
    }
    fs::create_dir_all(&dest_vault).map_err(|e| e.to_string())?;

    let mut extracted_bytes: u64 = 0;
    const MAX_TOTAL_BYTES: u64 = 500 * 1024 * 1024;
    for i in 0..archive.len() {
        let mut entry = archive.by_index(i).map_err(|e| e.to_string())?;
        let Some(rel) = entry.enclosed_name().map(|p| p.to_path_buf()) else {
            continue;
        };
        if entry.is_dir() {
            let _ = fs::create_dir_all(dest_vault.join(&rel));
            continue;
        }
        let ext = rel
            .extension()
            .and_then(|e| e.to_str())
            .unwrap_or("")
            .to_ascii_lowercase();
        if matches!(ext.as_str(), "exe" | "bat" | "cmd" | "ps1" | "msi" | "dll" | "vbs") {
            continue;
        }
        extracted_bytes = extracted_bytes.saturating_add(entry.size());
        if extracted_bytes > MAX_TOTAL_BYTES {
            let _ = fs::remove_dir_all(&dest_vault);
            return Err("Backup archive exceeds 500 MB safety limit.".to_string());
        }
        let out_path = dest_vault.join(&rel);
        if let Some(parent) = out_path.parent() {
            fs::create_dir_all(parent).map_err(|e| e.to_string())?;
        }
        let mut out_file = fs::File::create(&out_path).map_err(|e| e.to_string())?;
        std::io::copy(&mut entry, &mut out_file).map_err(|e| e.to_string())?;
    }

    // Ensure DB opens cleanly and notes index matches extracted files
    let conn = open_profile_db(&dest_vault)?;
    let _ = sync_vault_files_to_index(&conn, &dest_vault);

    let profile = Profile {
        id: Uuid::new_v4().to_string(),
        name: raw_name,
        vault_path: dest_vault.to_string_lossy().to_string(),
        accent_id: "violet".to_string(),
        created_at: now_iso(),
        cover_preset: Some("aurora".to_string()),
        cover_color: None,
        cover_image_path: None,
        icon_preset: Some("spark".to_string()),
    };
    state.profiles.push(profile.clone());
    state.active_profile_id = profile.id.clone();
    save_profiles_state(state)?;
    Ok(profile)
}

// ---------------------------------------------------------------------------
// Obsidian-Style Local CSS Snippets (<vault>/snippets/*.css) (v2.5.0)
// ---------------------------------------------------------------------------

pub fn ensure_snippets_dir(vault_path: &Path) -> Result<PathBuf, String> {
    let dir = vault_path.join("snippets");
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let readme = dir.join("README.txt");
    if !readme.exists() {
        let _ = fs::write(
            &readme,
            "Drop any .css files in this folder and toggle them on in Phour Settings -> Appearance -> Custom CSS Snippets.\n\
             Example (custom-font.css):\n\
             :root { --accent: #f43f5e; }\n",
        );
    }
    Ok(dir)
}

pub fn list_css_snippets(vault_path: &Path) -> Result<Vec<CssSnippet>, String> {
    let dir = vault_path.join("snippets");
    if !dir.is_dir() {
        return Ok(Vec::new());
    }
    let mut items = Vec::new();
    let entries = fs::read_dir(&dir).map_err(|e| e.to_string())?;
    for entry in entries.flatten() {
        let path = entry.path();
        if !path.is_file() {
            continue;
        }
        let ext = path
            .extension()
            .and_then(|e| e.to_str())
            .unwrap_or("")
            .to_ascii_lowercase();
        if ext != "css" {
            continue;
        }
        let name = path
            .file_name()
            .and_then(|n| n.to_str())
            .unwrap_or("")
            .to_string();
        if name.starts_with('.') || name.is_empty() {
            continue;
        }
        let meta = match fs::metadata(&path) {
            Ok(m) => m,
            Err(_) => continue,
        };
        if meta.len() > 100 * 1024 {
            continue;
        }
        if let Ok(content) = fs::read_to_string(&path) {
            items.push(CssSnippet {
                name,
                file_path: path.to_string_lossy().to_string(),
                content,
            });
        }
    }
    items.sort_by_key(|a| a.name.to_ascii_lowercase());
    Ok(items)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Read;

    fn temp_vault(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("phour-test-{}-{}", name, Uuid::new_v4()));
        fs::create_dir_all(&dir).expect("create temp vault");
        dir
    }

    #[test]
    fn sanitize_filename_guards_windows_reserved_and_illegal_chars() {
        assert_eq!(sanitize_filename("CON"), "CON-note");
        assert_eq!(sanitize_filename("nul"), "nul-note");
        assert_eq!(sanitize_filename("COM1"), "COM1-note");
        assert_eq!(sanitize_filename("  ...  "), "Untitled");
        assert_eq!(sanitize_filename("Q1: Launch / Plan?"), "Q1- Launch - Plan-");
        assert_eq!(sanitize_filename("Weekly Notes"), "Weekly Notes");
    }

    #[test]
    fn compute_streak_counts_consecutive_local_days() {
        let today = Local::now().date_naive();
        let d0 = today.format("%Y-%m-%d").to_string();
        let d1 = (today - chrono::Duration::days(1)).format("%Y-%m-%d").to_string();
        let d2 = (today - chrono::Duration::days(2)).format("%Y-%m-%d").to_string();
        let d4 = (today - chrono::Duration::days(4)).format("%Y-%m-%d").to_string();

        assert_eq!(compute_streak(&[]), 0);
        assert_eq!(compute_streak(std::slice::from_ref(&d0)), 1);
        assert_eq!(compute_streak(&[d2.clone(), d1.clone(), d0.clone()]), 3);
        // Yesterday-only streak stays alive until end of today
        assert_eq!(compute_streak(&[d2.clone(), d1.clone()]), 2);
        // Gap breaks streak cleanly
        assert_eq!(compute_streak(&[d4, d1, d0]), 2);
    }

    #[test]
    fn note_trash_restore_strips_uuid_prefix_and_preserves_content() {
        let vault = temp_vault("trash-restore");
        let conn = open_profile_db(&vault).expect("open db");

        let note = create_note(
            &conn,
            &vault,
            CreateNoteInput {
                title: "Design Spec".to_string(),
                content: Some("# Hello Phour\nLocal first!".to_string()),
                extension: Some("md".to_string()),
                color: None,
                folder: Some("Work".to_string()),
                pinned: Some(false),
                is_sticky: Some(false),
            },
        )
        .expect("create note");

        assert!(Path::new(&note.file_path).exists());
        delete_note(&conn, &note.id).expect("delete note");
        assert!(!Path::new(&note.file_path).exists());

        let trashed = list_trashed_notes(&vault).expect("list trash");
        assert_eq!(trashed.len(), 1);

        let restored = restore_trashed_note(&conn, &vault, &trashed[0].file_name)
            .expect("restore trashed note");
        assert_eq!(restored.title, "Design Spec");
        assert_eq!(restored.content, "# Hello Phour\nLocal first!");
        assert!(list_trashed_notes(&vault).expect("trash empty").is_empty());

        let _ = fs::remove_dir_all(&vault);
    }

    #[test]
    fn canvas_image_card_copies_to_vault_and_cleans_up_on_delete_without_touching_source() {
        let vault = temp_vault("canvas-img");
        let conn = open_profile_db(&vault).expect("open db");

        // External source image (1x1 PNG header bytes)
        let ext_src = std::env::temp_dir().join(format!("phour-src-{}.png", Uuid::new_v4()));
        fs::write(&ext_src, b"\x89PNG\r\n\x1a\nfake-png-bytes").expect("write source");

        let card = create_canvas_card(
            &conn,
            &vault,
            CreateCanvasCardInput {
                kind: None,
                title: Some("Moodboard".to_string()),
                content: None,
                color: Some("violet".to_string()),
                x: 48.0,
                y: 72.0,
                width: Some(320.0),
                height: Some(240.0),
                source_image_path: Some(ext_src.to_string_lossy().to_string()),
                image_data_url: None,
                linked_note_id: None,
            },
        )
        .expect("create image card");

        let copied = card.image_path.clone().expect("image path set");
        assert!(Path::new(&copied).exists());
        assert!(Path::new(&copied).starts_with(vault.join(".phour").join("canvas-assets")));

        // Export ZIP backup and verify .phour/phour.db and .phour/canvas-assets/* are included
        let out_dir = temp_vault("zip-out");
        let zip_path = export_workspace_backup_zip(&vault, "Personal", &out_dir).expect("export zip");
        let zip_file = fs::File::open(&zip_path).expect("open zip");
        let mut archive = zip::ZipArchive::new(zip_file).expect("read zip");
        let mut names = Vec::new();
        for i in 0..archive.len() {
            let mut f = archive.by_index(i).expect("zip entry");
            let mut buf = Vec::new();
            let _ = f.read_to_end(&mut buf);
            names.push(f.name().to_string());
        }
        assert!(names.iter().any(|n| n == ".phour/phour.db"));
        assert!(names.iter().any(|n| n.starts_with(".phour/canvas-assets/")));

        // Delete card: vault copy removed, user's external original untouched!
        delete_canvas_card(&conn, &vault, &card.id).expect("delete card");
        assert!(!Path::new(&copied).exists());
        assert!(ext_src.exists());

        let _ = fs::remove_file(&ext_src);
        let _ = fs::remove_dir_all(&out_dir);
        let _ = fs::remove_dir_all(&vault);
    }

    #[test]
    fn note_asset_saves_safely_and_blocks_path_traversal() {
        let vault = temp_vault("note-asset");
        let tiny_png_data = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X2dIAAAAASUVORK5CYII=";
        let (rel, abs) = save_note_asset_to_vault(&vault, None, Some(tiny_png_data))
            .expect("save data url asset");
        assert!(rel.starts_with(".phour/note-assets/"));
        assert!(Path::new(&abs).is_file());

        let resolved = resolve_note_asset_path(&vault, &rel).expect("resolve valid asset");
        assert_eq!(resolved, PathBuf::from(&abs));

        assert!(resolve_note_asset_path(&vault, ".phour/note-assets/../../secret.txt").is_err());
        assert!(resolve_note_asset_path(&vault, "notes/other.md").is_err());

        let _ = fs::remove_dir_all(&vault);
    }

    #[test]
    fn recurring_task_spawns_next_occurrence_and_skips_weekends() {
        assert_eq!(next_recurrence_date(Some("2026-12-25"), "daily").as_deref(), Some("2026-12-26"));
        // Friday -> Monday for weekdays
        assert_eq!(next_recurrence_date(Some("2026-12-25"), "weekdays").as_deref(), Some("2026-12-28"));
        assert_eq!(next_recurrence_date(Some("2026-12-25"), "weekly").as_deref(), Some("2027-01-01"));
        // Month-end clamping Jan 31 -> Feb 28
        assert_eq!(next_recurrence_date(Some("2026-01-31"), "monthly").as_deref(), Some("2026-02-28"));

        let vault = temp_vault("recurrence");
        let conn = open_profile_db(&vault).expect("open db");
        let created = create_task(
            &conn,
            CreateTaskInput {
                title: "Weekly standup prep".to_string(),
                description: None,
                priority: Some("high".to_string()),
                due_date: Some("2026-12-25".to_string()),
                due_time: Some("09:00".to_string()),
                tag_ids: None,
                estimated_duration: None,
                notes: None,
                recurrence: Some("weekly".to_string()),
                linked_note_id: Some("note-123".to_string()),
            },
        )
        .expect("create recurring task");

        update_task(
            &conn,
            UpdateTaskInput {
                id: created.id,
                title: None,
                description: None,
                completed: Some(true),
                archived: None,
                priority: None,
                due_date: None,
                due_time: None,
                tag_ids: None,
                estimated_duration: None,
                notes: None,
                recurrence: None,
                linked_note_id: None,
            },
        )
        .expect("complete recurring task");

        let all = list_tasks(&conn).expect("list tasks");
        assert_eq!(all.len(), 2);
        let next_open = all.iter().find(|t| !t.completed).expect("spawned next task");
        assert_eq!(next_open.due_date.as_deref(), Some("2027-01-01"));
        assert_eq!(next_open.recurrence.as_deref(), Some("weekly"));
        assert_eq!(next_open.linked_note_id.as_deref(), Some("note-123"));

        let _ = fs::remove_dir_all(&vault);
    }

    #[test]
    fn canvas_edges_and_note_embeds_cascade_cleanly_on_card_delete() {
        let vault = temp_vault("canvas-v2");
        let conn = open_profile_db(&vault).expect("open db");

        let frame = create_canvas_card(
            &conn,
            &vault,
            CreateCanvasCardInput {
                kind: Some("frame".to_string()),
                title: Some("Architecture".to_string()),
                content: None,
                color: Some("violet".to_string()),
                x: 24.0,
                y: 24.0,
                width: Some(560.0),
                height: Some(360.0),
                source_image_path: None,
                image_data_url: None,
                linked_note_id: None,
            },
        )
        .expect("create frame");
        assert_eq!(frame.kind, "frame");

        let note_card = create_canvas_card(
            &conn,
            &vault,
            CreateCanvasCardInput {
                kind: Some("note".to_string()),
                title: Some("Welcome to Phour".to_string()),
                content: None,
                color: Some("default".to_string()),
                x: 72.0,
                y: 96.0,
                width: None,
                height: None,
                source_image_path: None,
                image_data_url: None,
                linked_note_id: Some("note-abc".to_string()),
            },
        )
        .expect("create note card");
        assert_eq!(note_card.kind, "note");
        assert_eq!(note_card.linked_note_id.as_deref(), Some("note-abc"));

        let idea_card = create_canvas_card(
            &conn,
            &vault,
            CreateCanvasCardInput {
                kind: None,
                title: Some("Next step".to_string()),
                content: Some("Ship v1.6".to_string()),
                color: None,
                x: 420.0,
                y: 120.0,
                width: None,
                height: None,
                source_image_path: None,
                image_data_url: None,
                linked_note_id: None,
            },
        )
        .expect("create idea card");

        let edge = create_canvas_edge(
            &conn,
            CreateCanvasEdgeInput {
                from_card_id: note_card.id.clone(),
                to_card_id: idea_card.id.clone(),
                from_side: Some("right".to_string()),
                to_side: Some("left".to_string()),
                label: Some("feeds".to_string()),
                color: Some("violet".to_string()),
            },
        )
        .expect("create edge");
        assert_eq!(edge.label, "feeds");

        let updated = update_canvas_edge(
            &conn,
            UpdateCanvasEdgeInput {
                id: edge.id.clone(),
                from_side: None,
                to_side: None,
                label: Some("drives".to_string()),
                color: None,
            },
        )
        .expect("update edge");
        assert_eq!(updated.label, "drives");
        assert_eq!(list_canvas_edges(&conn).expect("list edges").len(), 1);

        // Deleting an endpoint card must cascade-delete connected edges
        delete_canvas_card(&conn, &vault, &idea_card.id).expect("delete card");
        assert!(list_canvas_edges(&conn).expect("edges empty").is_empty());

        let _ = fs::remove_dir_all(&vault);
    }

    #[test]
    fn import_markdown_vault_strips_notion_ids_and_preserves_folders() {
        assert_eq!(
            clean_imported_note_title("Project Spec 9a8b7c6d5e4f3a2b1c0d9e8f7a6b5c4d"),
            "Project Spec"
        );
        assert_eq!(clean_imported_note_title("Daily Notes"), "Daily Notes");

        let vault = temp_vault("import-dest");
        let src = temp_vault("import-src");
        fs::create_dir_all(src.join("Projects")).expect("projects");
        fs::create_dir_all(src.join(".obsidian")).expect("obs");
        fs::write(
            src.join("Projects/Roadmap 0123456789abcdef0123456789abcdef.md"),
            "# Q1 Roadmap\n- Ship v1.9",
        )
        .expect("write md");
        fs::write(src.join(".obsidian/app.json"), "{}").expect("obs json");

        let conn = open_profile_db(&vault).expect("open db");
        let summary = import_markdown_vault(&conn, &vault, &src, Some("Obsidian"))
            .expect("import vault");
        assert_eq!(summary.imported_notes, 1);

        let notes = list_notes(&conn, &vault).expect("list notes");
        let imported = notes.iter().find(|n| n.title == "Roadmap").expect("clean title");
        assert_eq!(imported.folder, "Obsidian/Projects");
        assert!(imported.content.contains("Ship v1.9"));

        // Source directory remains untouched
        assert!(src.join("Projects/Roadmap 0123456789abcdef0123456789abcdef.md").is_file());

        let _ = fs::remove_dir_all(&vault);
        let _ = fs::remove_dir_all(&src);
    }

    #[test]
    fn vault_zip_backup_exports_db_and_notes_cleanly() {
        let vault = temp_vault("backup-src");
        let conn = open_profile_db(&vault).expect("open db");
        let _ = create_note(
            &conn,
            &vault,
            CreateNoteInput {
                title: "Backup Test Note".to_string(),
                content: Some("# Hello Backup".to_string()),
                extension: Some("md".to_string()),
                color: None,
                folder: None,
                pinned: Some(true),
                is_sticky: Some(false),
            },
        )
        .expect("create note");

        let zip_path = std::env::temp_dir().join(format!("phour-backup-{}.zip", Uuid::new_v4()));
        let summary = export_vault_backup_zip(&vault, &zip_path).expect("export zip");
        assert!(summary.file_count >= 2);
        assert!(summary.total_bytes > 0);
        assert!(zip_path.is_file());

        // Verify archive contains both phour.db and the Markdown note
        let f = fs::File::open(&zip_path).expect("open zip");
        let mut archive = zip::ZipArchive::new(f).expect("parse zip");
        let mut names = Vec::new();
        for i in 0..archive.len() {
            names.push(archive.by_index(i).unwrap().name().to_string());
        }
        assert!(names.iter().any(|n| n.ends_with("phour.db")));
        assert!(names.iter().any(|n| n.contains("Backup Test Note.md")));

        let _ = fs::remove_file(&zip_path);
        let _ = fs::remove_dir_all(&vault);
    }

    #[test]
    fn list_css_snippets_reads_only_css_files_safely() {
        let vault = temp_vault("snippets");
        let dir = ensure_snippets_dir(&vault).expect("ensure snippets dir");
        fs::write(dir.join("calm.css"), ":root { --accent: #10b981; }").expect("write css");
        fs::write(dir.join("ignore.txt"), "not css").expect("write txt");

        let snippets = list_css_snippets(&vault).expect("list snippets");
        assert_eq!(snippets.len(), 1);
        assert_eq!(snippets[0].name, "calm.css");
        assert!(snippets[0].content.contains("#10b981"));

        let _ = fs::remove_dir_all(&vault);
    }
}
