use crate::models::{RemoteWorkspace, SyncConflict, SyncDiffSummary};
use crate::storage;
use keyring::Entry;
use rusqlite::Connection;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::path::Path;

const KEYRING_SERVICE: &str = "tech.r4yv.phour";
const KEYRING_USER: &str = "phour-web-sync-token";

pub fn save_sync_token(token: &str) -> Result<(), String> {
    let trimmed = token.trim();
    if trimmed.is_empty() {
        return Err("Sync token cannot be empty".to_string());
    }
    let entry = Entry::new(KEYRING_SERVICE, KEYRING_USER).map_err(|e| e.to_string())?;
    entry
        .set_password(trimmed)
        .map_err(|e| format!("Failed saving token in Windows Credential Manager: {}", e))
}

pub fn load_sync_token() -> Result<Option<String>, String> {
    let entry = Entry::new(KEYRING_SERVICE, KEYRING_USER).map_err(|e| e.to_string())?;
    match entry.get_password() {
        Ok(tok) if !tok.trim().is_empty() => Ok(Some(tok)),
        Ok(_) => Ok(None),
        Err(keyring::Error::NoEntry) => Ok(None),
        Err(e) => Err(format!("Failed reading Credential Manager: {}", e)),
    }
}

pub fn clear_sync_token() -> Result<(), String> {
    let entry = Entry::new(KEYRING_SERVICE, KEYRING_USER).map_err(|e| e.to_string())?;
    match entry.delete_credential() {
        Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
        Err(e) => Err(format!("Failed clearing token: {}", e)),
    }
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
struct RemoteTask {
    remote_id: String,
    title: String,
    description: Option<String>,
    completed: bool,
    archived: bool,
    priority: String,
    due_date: Option<String>,
    due_time: Option<String>,
    tag_ids: Vec<String>,
    estimated_duration: Option<i64>,
    completed_at: Option<String>,
    notes: Option<String>,
    created_at: String,
    updated_at: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
struct RemoteHabit {
    remote_id: String,
    title: String,
    frequency: String,
    streak: i64,
    completed_dates: Vec<String>,
    created_at: String,
    updated_at: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
struct RemoteFocus {
    remote_id: String,
    duration: i64,
    completed: bool,
    started_at: String,
    ended_at: Option<String>,
    updated_at: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
struct RemoteNote {
    remote_id: String,
    title: String,
    content: String,
    color: String,
    is_sticky: bool,
    updated_at: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct PullResponse {
    server_time: String,
    tasks: Vec<RemoteTask>,
    habits: Vec<RemoteHabit>,
    focus_sessions: Vec<RemoteFocus>,
    notes: Vec<RemoteNote>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct PushTaskPayload {
    local_id: String,
    remote_id: Option<String>,
    title: String,
    description: Option<String>,
    completed: bool,
    archived: bool,
    priority: String,
    due_date: Option<String>,
    due_time: Option<String>,
    tag_ids: Vec<String>,
    estimated_duration: Option<i64>,
    completed_at: Option<String>,
    notes: Option<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct PushHabitPayload {
    local_id: String,
    remote_id: Option<String>,
    title: String,
    frequency: String,
    streak: i64,
    completed_dates: Vec<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct PushFocusPayload {
    local_id: String,
    remote_id: Option<String>,
    duration: i64,
    completed: bool,
    started_at: String,
    ended_at: Option<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct PushNotePayload {
    local_id: String,
    remote_id: Option<String>,
    title: String,
    content: String,
    color: String,
    is_sticky: bool,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct PushDeletedPayload {
    entity_type: String,
    remote_id: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct PushRequest {
    workspace_id: String,
    tasks: Vec<PushTaskPayload>,
    habits: Vec<PushHabitPayload>,
    focus_sessions: Vec<PushFocusPayload>,
    notes: Vec<PushNotePayload>,
    deleted: Vec<PushDeletedPayload>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct PushIdMap {
    tasks: HashMap<String, String>,
    habits: HashMap<String, String>,
    focus_sessions: HashMap<String, String>,
    notes: HashMap<String, String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct PushResponse {
    synced_at: String,
    id_map: PushIdMap,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncExecutionResult {
    pub synced_at: String,
    pub pushed: usize,
    pub pulled: usize,
}

pub async fn fetch_remote_workspaces(base_url: &str) -> Result<Vec<RemoteWorkspace>, String> {
    let token = load_sync_token()?.ok_or_else(|| "Not connected to Phour Web yet".to_string())?;
    let endpoint = format!(
        "{}/api/sync/desktop/workspaces",
        base_url.trim_end_matches('/')
    );

    let client = reqwest::Client::new();
    let res = client
        .get(&endpoint)
        .bearer_auth(token)
        .send()
        .await
        .map_err(|e| format!("Network error reaching Phour Web: {}", e))?;

    if !res.status().is_success() {
        return Err(format!(
            "Phour Web returned status {} (check that your Sync Token is valid)",
            res.status()
        ));
    }

    #[derive(serde::Deserialize)]
    struct WorkspaceResponse {
        workspaces: Vec<RemoteWorkspace>,
    }

    let body: WorkspaceResponse = res
        .json()
        .await
        .map_err(|e| format!("Unexpected response from Phour Web: {}", e))?;

    Ok(body.workspaces)
}

async fn pull_remote(base_url: &str, workspace_id: &str) -> Result<PullResponse, String> {
    let token = load_sync_token()?.ok_or_else(|| "Not connected to Phour Web yet".to_string())?;
    let endpoint = format!("{}/api/sync/desktop/pull", base_url.trim_end_matches('/'));
    let client = reqwest::Client::new();
    let res = client
        .get(&endpoint)
        .query(&[("workspaceId", workspace_id)])
        .bearer_auth(token)
        .send()
        .await
        .map_err(|e| format!("Network error pulling from Phour Web: {}", e))?;

    if !res.status().is_success() {
        return Err(format!("Phour Web pull failed with status {}", res.status()));
    }

    res.json::<PullResponse>()
        .await
        .map_err(|e| format!("Malformed pull response from Phour Web: {}", e))
}

fn is_after(ts: &str, baseline: Option<&str>) -> bool {
    match baseline {
        Some(b) => ts > b,
        None => true,
    }
}

pub async fn preview_sync_diff(
    base_url: &str,
    workspace_id: &str,
    vault_path: &Path,
    last_synced_at: Option<String>,
) -> Result<SyncDiffSummary, String> {
    let remote = pull_remote(base_url, workspace_id).await?;
    let conn = storage::open_profile_db(vault_path)?;
    let local_tasks = storage::list_tasks(&conn)?;
    let local_habits = storage::list_habits(&conn)?;
    let local_focus = storage::list_focus_sessions(&conn)?;
    let local_notes = storage::list_notes(&conn, vault_path)?;
    let tombstones = storage::list_tombstones(&conn)?;
    let base = last_synced_at.as_deref();

    let mut conflicts: Vec<SyncConflict> = Vec::new();
    let mut push_tasks = tombstones.iter().filter(|t| t.entity_type == "task").count();
    let mut pull_tasks = 0usize;

    let remote_task_map: HashMap<&str, &RemoteTask> =
        remote.tasks.iter().map(|t| (t.remote_id.as_str(), t)).collect();
    for lt in &local_tasks {
        match lt.remote_id.as_deref() {
            None => push_tasks += 1,
            Some(rid) => {
                if let Some(rt) = remote_task_map.get(rid) {
                    let l_dirty = is_after(&lt.updated_at, base);
                    let r_dirty = is_after(&rt.updated_at, base);
                    if l_dirty && r_dirty && lt.updated_at != rt.updated_at {
                        conflicts.push(SyncConflict {
                            entity_type: "task".to_string(),
                            local_id: lt.id.clone(),
                            remote_id: rid.to_string(),
                            title: lt.title.clone(),
                            local_updated_at: lt.updated_at.clone(),
                            remote_updated_at: rt.updated_at.clone(),
                        });
                    } else if l_dirty && lt.updated_at > rt.updated_at {
                        push_tasks += 1;
                    }
                } else {
                    push_tasks += 1;
                }
            }
        }
    }
    let local_task_rids: HashMap<&str, &str> = local_tasks
        .iter()
        .filter_map(|t| t.remote_id.as_deref().map(|r| (r, t.updated_at.as_str())))
        .collect();
    for rt in &remote.tasks {
        match local_task_rids.get(rt.remote_id.as_str()) {
            None => pull_tasks += 1,
            Some(l_ts) if rt.updated_at.as_str() > *l_ts => pull_tasks += 1,
            _ => {}
        }
    }

    let mut push_habits = tombstones.iter().filter(|t| t.entity_type == "habit").count();
    let mut pull_habits = 0usize;
    let local_habit_rids: HashMap<&str, &str> = local_habits
        .iter()
        .filter_map(|h| h.remote_id.as_deref().map(|r| (r, h.updated_at.as_str())))
        .collect();
    for lh in &local_habits {
        if lh.remote_id.is_none() || is_after(&lh.updated_at, base) {
            push_habits += 1;
        }
    }
    for rh in &remote.habits {
        match local_habit_rids.get(rh.remote_id.as_str()) {
            None => pull_habits += 1,
            Some(l_ts) if rh.updated_at.as_str() > *l_ts => pull_habits += 1,
            _ => {}
        }
    }

    let push_focus = local_focus.iter().filter(|f| f.remote_id.is_none()).count();
    let local_focus_rids: HashMap<&str, ()> = local_focus
        .iter()
        .filter_map(|f| f.remote_id.as_deref().map(|r| (r, ())))
        .collect();
    let pull_focus = remote
        .focus_sessions
        .iter()
        .filter(|rf| !local_focus_rids.contains_key(rf.remote_id.as_str()))
        .count();

    let mut push_notes = tombstones.iter().filter(|t| t.entity_type == "note").count();
    let mut pull_notes = 0usize;
    let local_note_rids: HashMap<&str, &str> = local_notes
        .iter()
        .filter_map(|n| n.remote_id.as_deref().map(|r| (r, n.updated_at.as_str())))
        .collect();
    for ln in &local_notes {
        if ln.remote_id.is_none() || is_after(&ln.updated_at, base) {
            push_notes += 1;
        }
    }
    for rn in &remote.notes {
        match local_note_rids.get(rn.remote_id.as_str()) {
            None => pull_notes += 1,
            Some(l_ts) if rn.updated_at.as_str() > *l_ts => pull_notes += 1,
            _ => {}
        }
    }

    Ok(SyncDiffSummary {
        push_tasks,
        pull_tasks,
        push_habits,
        pull_habits,
        push_focus,
        pull_focus,
        push_notes,
        pull_notes,
        conflicts,
    })
}

pub async fn execute_sync(
    base_url: &str,
    workspace_id: &str,
    profile_id: &str,
    vault_path: &Path,
    mode: &str,
) -> Result<SyncExecutionResult, String> {
    let token = load_sync_token()?.ok_or_else(|| "Not connected to Phour Web yet".to_string())?;
    let remote = pull_remote(base_url, workspace_id).await?;
    let conn = storage::open_profile_db(vault_path)?;

    let mut pulled = 0usize;
    let mut pushed = 0usize;

    // 1. Pull phase (merge or pull)
    if mode == "pull" || mode == "merge" {
        let local_tasks = storage::list_tasks(&conn)?;
        let local_task_ts: HashMap<String, String> = local_tasks
            .iter()
            .filter_map(|t| t.remote_id.clone().map(|r| (r, t.updated_at.clone())))
            .collect();

        for rt in &remote.tasks {
            let should_apply = mode == "pull"
                || match local_task_ts.get(&rt.remote_id) {
                    None => true,
                    Some(l_ts) => rt.updated_at > *l_ts,
                };
            if should_apply {
                storage::upsert_task_from_remote(
                    &conn,
                    &rt.remote_id,
                    &rt.title,
                    rt.description.as_deref(),
                    rt.completed,
                    rt.archived,
                    &rt.priority,
                    rt.due_date.as_deref(),
                    rt.due_time.as_deref(),
                    &rt.tag_ids,
                    rt.estimated_duration,
                    rt.completed_at.as_deref(),
                    rt.notes.as_deref(),
                    &rt.created_at,
                    &rt.updated_at,
                )?;
                pulled += 1;
            }
        }

        let local_habits = storage::list_habits(&conn)?;
        let local_habit_ts: HashMap<String, String> = local_habits
            .iter()
            .filter_map(|h| h.remote_id.clone().map(|r| (r, h.updated_at.clone())))
            .collect();

        for rh in &remote.habits {
            let should_apply = mode == "pull"
                || match local_habit_ts.get(&rh.remote_id) {
                    None => true,
                    Some(l_ts) => rh.updated_at > *l_ts,
                };
            if should_apply {
                storage::upsert_habit_from_remote(
                    &conn,
                    &rh.remote_id,
                    &rh.title,
                    &rh.frequency,
                    rh.streak,
                    &rh.completed_dates,
                    &rh.created_at,
                    &rh.updated_at,
                )?;
                pulled += 1;
            }
        }

        let existing_focus_rids: std::collections::HashSet<String> = storage::list_focus_sessions(&conn)?
            .into_iter()
            .filter_map(|f| f.remote_id)
            .collect();

        for rf in &remote.focus_sessions {
            let is_new = !existing_focus_rids.contains(&rf.remote_id);
            storage::upsert_focus_from_remote(
                &conn,
                &rf.remote_id,
                rf.duration,
                rf.completed,
                &rf.started_at,
                rf.ended_at.as_deref(),
                &rf.updated_at,
            )?;
            if is_new {
                pulled += 1;
            }
        }

        let local_notes = storage::list_notes(&conn, vault_path)?;
        let local_note_ts: HashMap<String, String> = local_notes
            .iter()
            .filter_map(|n| n.remote_id.clone().map(|r| (r, n.updated_at.clone())))
            .collect();

        for rn in &remote.notes {
            let should_apply = mode == "pull"
                || match local_note_ts.get(&rn.remote_id) {
                    None => true,
                    Some(l_ts) => rn.updated_at > *l_ts,
                };
            if should_apply {
                storage::upsert_note_from_remote(
                    &conn,
                    vault_path,
                    &rn.remote_id,
                    &rn.title,
                    &rn.content,
                    &rn.color,
                    rn.is_sticky,
                    &rn.updated_at,
                )?;
                pulled += 1;
            }
        }
    }

    // 2. Push phase (merge or push)
    let mut synced_at = remote.server_time;
    if mode == "push" || mode == "merge" {
        let local_tasks = storage::list_tasks(&conn)?;
        let local_habits = storage::list_habits(&conn)?;
        let local_focus = storage::list_focus_sessions(&conn)?;
        let local_notes = storage::list_notes(&conn, vault_path)?;
        let tombstones = storage::list_tombstones(&conn)?;

        let remote_task_ts: HashMap<&str, &str> = remote
            .tasks
            .iter()
            .map(|t| (t.remote_id.as_str(), t.updated_at.as_str()))
            .collect();
        let remote_habit_ts: HashMap<&str, &str> = remote
            .habits
            .iter()
            .map(|h| (h.remote_id.as_str(), h.updated_at.as_str()))
            .collect();
        let remote_note_ts: HashMap<&str, &str> = remote
            .notes
            .iter()
            .map(|n| (n.remote_id.as_str(), n.updated_at.as_str()))
            .collect();

        let push_tasks: Vec<PushTaskPayload> = local_tasks
            .into_iter()
            .filter(|t| {
                mode == "push"
                    || match t.remote_id.as_deref() {
                        None => true,
                        Some(rid) => match remote_task_ts.get(rid) {
                            None => true,
                            Some(r_ts) => t.updated_at.as_str() > *r_ts,
                        },
                    }
            })
            .map(|t| PushTaskPayload {
                local_id: t.id,
                remote_id: t.remote_id,
                title: t.title,
                description: t.description,
                completed: t.completed,
                archived: t.archived,
                priority: t.priority,
                due_date: t.due_date,
                due_time: t.due_time,
                tag_ids: t.tag_ids,
                estimated_duration: t.estimated_duration,
                completed_at: t.completed_at,
                notes: t.notes,
            })
            .collect();

        let push_habits: Vec<PushHabitPayload> = local_habits
            .into_iter()
            .filter(|h| {
                mode == "push"
                    || match h.remote_id.as_deref() {
                        None => true,
                        Some(rid) => match remote_habit_ts.get(rid) {
                            None => true,
                            Some(r_ts) => h.updated_at.as_str() > *r_ts,
                        },
                    }
            })
            .map(|h| PushHabitPayload {
                local_id: h.id,
                remote_id: h.remote_id,
                title: h.title,
                frequency: h.frequency,
                streak: h.streak,
                completed_dates: h.completed_dates,
            })
            .collect();

        let push_focus: Vec<PushFocusPayload> = local_focus
            .into_iter()
            .filter(|f| f.remote_id.is_none())
            .map(|f| PushFocusPayload {
                local_id: f.id,
                remote_id: f.remote_id,
                duration: f.duration,
                completed: f.completed,
                started_at: f.started_at,
                ended_at: f.ended_at,
            })
            .collect();

        let push_notes: Vec<PushNotePayload> = local_notes
            .into_iter()
            .filter(|n| n.content.len() <= 200_000)
            .filter(|n| {
                mode == "push"
                    || match n.remote_id.as_deref() {
                        None => true,
                        Some(rid) => match remote_note_ts.get(rid) {
                            None => true,
                            Some(r_ts) => n.updated_at.as_str() > *r_ts,
                        },
                    }
            })
            .map(|n| PushNotePayload {
                local_id: n.id,
                remote_id: n.remote_id,
                title: n.title,
                content: n.content,
                color: n.color,
                is_sticky: n.is_sticky,
            })
            .collect();

        let deleted: Vec<PushDeletedPayload> = tombstones
            .into_iter()
            .map(|t| PushDeletedPayload {
                entity_type: t.entity_type,
                remote_id: t.remote_id,
            })
            .collect();

        pushed = push_tasks.len()
            + push_habits.len()
            + push_focus.len()
            + push_notes.len()
            + deleted.len();

        if pushed > 0 {
            let endpoint = format!("{}/api/sync/desktop/push", base_url.trim_end_matches('/'));
            let client = reqwest::Client::new();
            let res = client
                .post(&endpoint)
                .bearer_auth(token)
                .json(&PushRequest {
                    workspace_id: workspace_id.to_string(),
                    tasks: push_tasks,
                    habits: push_habits,
                    focus_sessions: push_focus,
                    notes: push_notes,
                    deleted,
                })
                .send()
                .await
                .map_err(|e| format!("Network error pushing to Phour Web: {}", e))?;

            if !res.status().is_success() {
                return Err(format!("Phour Web push failed with status {}", res.status()));
            }

            let body: PushResponse = res
                .json()
                .await
                .map_err(|e| format!("Malformed push response from Phour Web: {}", e))?;

            for (local_id, remote_id) in body.id_map.tasks {
                let _ = storage::set_remote_id(&conn, "tasks", &local_id, &remote_id);
            }
            for (local_id, remote_id) in body.id_map.habits {
                let _ = storage::set_remote_id(&conn, "habits", &local_id, &remote_id);
            }
            for (local_id, remote_id) in body.id_map.focus_sessions {
                let _ = storage::set_remote_id(&conn, "focus_sessions", &local_id, &remote_id);
            }
            for (local_id, remote_id) in body.id_map.notes {
                let _ = storage::set_remote_id(&conn, "notes_index", &local_id, &remote_id);
            }
            storage::clear_tombstones(&conn)?;
            synced_at = body.synced_at;
        }
    }

    storage::update_sync_link_timestamp(&conn, profile_id, &synced_at)?;
    Ok(SyncExecutionResult {
        synced_at,
        pushed,
        pulled,
    })
}

#[allow(dead_code)]
fn _keep_conn_ref(_: &Connection) {}
