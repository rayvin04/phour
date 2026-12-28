use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Profile {
    pub id: String,
    pub name: String,
    pub vault_path: String,
    pub accent_id: String,
    #[serde(default)]
    pub cover_preset: Option<String>,
    #[serde(default)]
    pub cover_color: Option<String>,
    #[serde(default)]
    pub cover_image_path: Option<String>,
    #[serde(default)]
    pub icon_preset: Option<String>,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProfilesState {
    pub active_profile_id: String,
    pub profiles: Vec<Profile>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppSettings {
    pub theme: String,        // "dark" | "light"
    pub accent_id: String,    // "violet" | "ocean" | "moss" | "rose" | "amber" | "slate"
    pub close_to_tray: bool,
    pub mica_effect: bool,
    pub sync_base_url: String,
}

impl Default for AppSettings {
    fn default() -> Self {
        Self {
            theme: "dark".to_string(),
            accent_id: "violet".to_string(),
            close_to_tray: true,
            mica_effect: true,
            sync_base_url: "https://phour.r4yv.tech".to_string(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Task {
    pub id: String,
    pub remote_id: Option<String>,
    pub title: String,
    pub description: Option<String>,
    pub completed: bool,
    pub archived: bool,
    pub priority: String, // "low" | "medium" | "high"
    pub due_date: Option<String>,
    pub due_time: Option<String>,
    pub tag_ids: Vec<String>,
    pub estimated_duration: Option<i64>,
    pub completed_at: Option<String>,
    pub notes: Option<String>,
    pub recurrence: Option<String>, // "daily" | "weekdays" | "weekly" | "monthly"
    pub linked_note_id: Option<String>,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateTaskInput {
    pub title: String,
    pub description: Option<String>,
    pub priority: Option<String>,
    pub due_date: Option<String>,
    pub due_time: Option<String>,
    pub tag_ids: Option<Vec<String>>,
    pub estimated_duration: Option<i64>,
    pub notes: Option<String>,
    pub recurrence: Option<String>,
    pub linked_note_id: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateTaskInput {
    pub id: String,
    pub title: Option<String>,
    pub description: Option<String>,
    pub completed: Option<bool>,
    pub archived: Option<bool>,
    pub priority: Option<String>,
    pub due_date: Option<String>,
    pub due_time: Option<String>,
    pub tag_ids: Option<Vec<String>>,
    pub estimated_duration: Option<i64>,
    pub notes: Option<String>,
    pub recurrence: Option<String>,
    pub linked_note_id: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Habit {
    pub id: String,
    pub remote_id: Option<String>,
    pub title: String,
    pub frequency: String, // "daily" | "weekdays" | "weekly"
    pub streak: i64,
    pub completed_dates: Vec<String>,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateHabitInput {
    pub title: String,
    pub frequency: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FocusSession {
    pub id: String,
    pub remote_id: Option<String>,
    pub duration: i64, // seconds
    pub completed: bool,
    pub started_at: String,
    pub ended_at: Option<String>,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateFocusSessionInput {
    pub duration: i64,
    pub completed: bool,
    pub started_at: String,
    pub ended_at: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NoteItem {
    pub id: String,
    pub remote_id: Option<String>,
    pub title: String,
    pub file_name: String,
    pub file_path: String,
    pub extension: String, // "md" | "txt"
    pub content: String,
    pub excerpt: String,
    pub color: String,
    pub folder: String,
    pub pinned: bool,
    pub is_sticky: bool,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateNoteInput {
    pub title: String,
    pub content: Option<String>,
    pub extension: Option<String>,
    pub color: Option<String>,
    pub folder: Option<String>,
    pub pinned: Option<bool>,
    pub is_sticky: Option<bool>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateNoteInput {
    pub id: String,
    pub title: Option<String>,
    pub content: Option<String>,
    pub color: Option<String>,
    pub folder: Option<String>,
    pub pinned: Option<bool>,
    pub is_sticky: Option<bool>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Subtask {
    pub id: String,
    pub task_id: String,
    pub title: String,
    pub completed: bool,
    pub sort_order: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OpenedFile {
    pub path: String,
    pub name: String,
    pub kind: String, // "docx" | "md" | "txt" | "pdf" | "image"
    pub last_opened_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StickyWindowState {
    pub note_id: String,
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
    pub color: String,
    pub always_on_top: bool,
    pub is_open: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MountedFolder {
    pub id: String,
    pub label: String,
    pub abs_path: String,
    pub pinned: bool,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FsEntry {
    pub name: String,
    pub path: String,
    pub is_dir: bool,
    pub extension: String,
    pub size: u64,
    pub modified_at: Option<String>,
    pub editable_in_phour: bool,
    pub readable_docx: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ZipEntryItem {
    pub name: String,
    pub inner_path: String,
    pub is_dir: bool,
    pub extension: String,
    pub size: u64,
    pub compressed_size: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TextPreviewResult {
    pub text: String,
    pub encoding: String,
    pub truncated: bool,
    pub total_bytes: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DiskUsageItem {
    pub name: String,
    pub path: String,
    pub is_dir: bool,
    pub size: u64,
    pub file_count: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DiskUsageReport {
    pub root_path: String,
    pub total_bytes: u64,
    pub total_files: u64,
    pub total_dirs: u64,
    pub truncated: bool,
    pub items: Vec<DiskUsageItem>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DocxBlock {
    pub kind: String, // "h1" | "h2" | "h3" | "list" | "paragraph"
    pub text: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DocxDocument {
    pub file_name: String,
    pub file_path: String,
    pub blocks: Vec<DocxBlock>,
    pub markdown: String,
    pub word_count: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncLink {
    pub profile_id: String,
    pub remote_workspace_id: String,
    pub remote_workspace_name: String,
    pub last_synced_at: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RemoteWorkspace {
    pub id: String,
    pub name: String,
    pub visibility: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncDiffSummary {
    pub push_tasks: usize,
    pub pull_tasks: usize,
    pub push_habits: usize,
    pub pull_habits: usize,
    pub push_focus: usize,
    pub pull_focus: usize,
    pub push_notes: usize,
    pub pull_notes: usize,
    pub conflicts: Vec<SyncConflict>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CanvasCard {
    pub id: String,
    pub kind: String, // "card" | "image" | "note" | "frame"
    pub title: String,
    pub content: String,
    pub color: String,
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
    pub image_path: Option<String>,
    pub linked_note_id: Option<String>,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateCanvasCardInput {
    pub kind: Option<String>,
    pub title: Option<String>,
    pub content: Option<String>,
    pub color: Option<String>,
    pub x: f64,
    pub y: f64,
    pub width: Option<f64>,
    pub height: Option<f64>,
    pub source_image_path: Option<String>,
    pub image_data_url: Option<String>,
    pub linked_note_id: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateCanvasCardInput {
    pub id: String,
    pub kind: Option<String>,
    pub title: Option<String>,
    pub content: Option<String>,
    pub color: Option<String>,
    pub x: Option<f64>,
    pub y: Option<f64>,
    pub width: Option<f64>,
    pub height: Option<f64>,
    pub source_image_path: Option<String>,
    pub image_data_url: Option<String>,
    pub linked_note_id: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CanvasEdge {
    pub id: String,
    pub from_card_id: String,
    pub to_card_id: String,
    pub from_side: String, // "top" | "right" | "bottom" | "left"
    pub to_side: String,
    pub label: String,
    pub color: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateCanvasEdgeInput {
    pub from_card_id: String,
    pub to_card_id: String,
    pub from_side: Option<String>,
    pub to_side: Option<String>,
    pub label: Option<String>,
    pub color: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateCanvasEdgeInput {
    pub id: String,
    pub from_side: Option<String>,
    pub to_side: Option<String>,
    pub label: Option<String>,
    pub color: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TrashedNote {
    pub file_name: String,
    pub file_path: String,
    pub size: u64,
    pub modified_at: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VaultImportSummary {
    pub imported_notes: usize,
    pub imported_assets: usize,
    pub skipped_files: usize,
    pub target_folder: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VaultBackupResult {
    pub zip_path: String,
    pub file_count: usize,
    pub total_bytes: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CssSnippet {
    pub name: String,
    pub file_path: String,
    pub content: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncConflict {
    pub entity_type: String,
    pub local_id: String,
    pub remote_id: String,
    pub title: String,
    pub local_updated_at: String,
    pub remote_updated_at: String,
}
