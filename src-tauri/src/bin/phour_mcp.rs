use phour_lib::models::{CreateNoteInput, CreateTaskInput, Profile, UpdateTaskInput};
use phour_lib::storage;
use serde_json::{json, Value};
use std::io::{self, BufRead, Write};
use std::path::PathBuf;

const PROTOCOL_VERSION: &str = "2024-11-05";
const SERVER_VERSION: &str = "1.5.0";

fn resolve_profile(workspace_name: Option<&str>) -> Result<Profile, String> {
    let state = storage::load_or_init_profiles()?;
    if let Some(name) = workspace_name.map(str::trim).filter(|s| !s.is_empty()) {
        let lower = name.to_ascii_lowercase();
        if let Some(found) = state
            .profiles
            .iter()
            .find(|p| p.name.to_ascii_lowercase() == lower || p.id == name)
        {
            return Ok(found.clone());
        }
        return Err(format!("Local workspace '{}' not found.", name));
    }
    storage::get_active_profile(&state)
}

fn tool_definitions() -> Value {
    json!([
        {
            "name": "phour_list_workspaces",
            "description": "List all local offline Phour Desktop workspaces on this computer.",
            "inputSchema": {
                "type": "object",
                "properties": {},
                "additionalProperties": false
            }
        },
        {
            "name": "phour_list_tasks",
            "description": "List tasks from the active (or named) local Phour workspace.",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "workspace": { "type": "string", "description": "Optional workspace name or ID." },
                    "includeCompleted": { "type": "boolean", "description": "Include completed tasks (default: true)." }
                },
                "additionalProperties": false
            }
        },
        {
            "name": "phour_create_task",
            "description": "Create a new offline task inside the active (or named) local Phour workspace.",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "title": { "type": "string", "description": "Task title." },
                    "description": { "type": "string", "description": "Optional task description." },
                    "priority": { "type": "string", "enum": ["low", "medium", "high"], "description": "Optional priority." },
                    "dueDate": { "type": "string", "description": "Optional ISO date (YYYY-MM-DD)." },
                    "workspace": { "type": "string", "description": "Optional workspace name or ID." }
                },
                "required": ["title"],
                "additionalProperties": false
            }
        },
        {
            "name": "phour_toggle_task",
            "description": "Mark a local Phour task completed or open by task ID.",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "id": { "type": "string", "description": "Task ID." },
                    "completed": { "type": "boolean", "description": "True to mark complete, false to reopen." },
                    "workspace": { "type": "string", "description": "Optional workspace name or ID." }
                },
                "required": ["id", "completed"],
                "additionalProperties": false
            }
        },
        {
            "name": "phour_list_habits",
            "description": "List habits and current streak counts from a local Phour workspace.",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "workspace": { "type": "string", "description": "Optional workspace name or ID." }
                },
                "additionalProperties": false
            }
        },
        {
            "name": "phour_search_notes",
            "description": "Search local Markdown (.md) and text (.txt) Vault notes by title or content.",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "query": { "type": "string", "description": "Optional substring query (empty lists all notes)." },
                    "workspace": { "type": "string", "description": "Optional workspace name or ID." }
                },
                "additionalProperties": false
            }
        },
        {
            "name": "phour_create_note",
            "description": "Create a new Markdown (.md) or text (.txt) note in the local Phour Vault.",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "title": { "type": "string", "description": "Note title." },
                    "content": { "type": "string", "description": "Note content." },
                    "folder": { "type": "string", "description": "Optional Vault subfolder." },
                    "extension": { "type": "string", "enum": ["md", "txt"], "description": "File format (default: md)." },
                    "isSticky": { "type": "boolean", "description": "Save inside stickies/ folder if true." },
                    "workspace": { "type": "string", "description": "Optional workspace name or ID." }
                },
                "required": ["title"],
                "additionalProperties": false
            }
        }
    ])
}

fn call_tool(name: &str, args: &Value) -> Result<Value, String> {
    let ws = args.get("workspace").and_then(Value::as_str);

    match name {
        "phour_list_workspaces" => {
            let state = storage::load_or_init_profiles()?;
            let items: Vec<Value> = state
                .profiles
                .iter()
                .map(|p| {
                    json!({
                        "id": p.id,
                        "name": p.name,
                        "vaultPath": p.vault_path,
                        "active": p.id == state.active_profile_id
                    })
                })
                .collect();
            Ok(json!({ "workspaces": items }))
        }
        "phour_list_tasks" => {
            let profile = resolve_profile(ws)?;
            let conn = storage::open_profile_db(&PathBuf::from(&profile.vault_path))?;
            let include_completed = args
                .get("includeCompleted")
                .and_then(Value::as_bool)
                .unwrap_or(true);
            let tasks: Vec<_> = storage::list_tasks(&conn)?
                .into_iter()
                .filter(|t| !t.archived && (include_completed || !t.completed))
                .collect();
            Ok(json!({ "workspace": profile.name, "tasks": tasks }))
        }
        "phour_create_task" => {
            let title = args
                .get("title")
                .and_then(Value::as_str)
                .map(str::trim)
                .filter(|s| !s.is_empty())
                .ok_or_else(|| "Missing required 'title' string.".to_string())?;
            let profile = resolve_profile(ws)?;
            let conn = storage::open_profile_db(&PathBuf::from(&profile.vault_path))?;
            let task = storage::create_task(
                &conn,
                CreateTaskInput {
                    title: title.to_string(),
                    description: args.get("description").and_then(Value::as_str).map(String::from),
                    priority: args.get("priority").and_then(Value::as_str).map(String::from),
                    due_date: args.get("dueDate").and_then(Value::as_str).map(String::from),
                    due_time: None,
                    tag_ids: None,
                    estimated_duration: None,
                    notes: None,
                    recurrence: args.get("recurrence").and_then(Value::as_str).map(String::from),
                    linked_note_id: None,
                },
            )?;
            Ok(json!({ "workspace": profile.name, "task": task }))
        }
        "phour_toggle_task" => {
            let id = args
                .get("id")
                .and_then(Value::as_str)
                .ok_or_else(|| "Missing required 'id' string.".to_string())?;
            let completed = args
                .get("completed")
                .and_then(Value::as_bool)
                .ok_or_else(|| "Missing required 'completed' boolean.".to_string())?;
            let profile = resolve_profile(ws)?;
            let conn = storage::open_profile_db(&PathBuf::from(&profile.vault_path))?;
            let task = storage::update_task(
                &conn,
                UpdateTaskInput {
                    id: id.to_string(),
                    title: None,
                    description: None,
                    completed: Some(completed),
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
            )?;
            Ok(json!({ "workspace": profile.name, "task": task }))
        }
        "phour_list_habits" => {
            let profile = resolve_profile(ws)?;
            let conn = storage::open_profile_db(&PathBuf::from(&profile.vault_path))?;
            let habits = storage::list_habits(&conn)?;
            Ok(json!({ "workspace": profile.name, "habits": habits }))
        }
        "phour_search_notes" => {
            let profile = resolve_profile(ws)?;
            let vault = PathBuf::from(&profile.vault_path);
            let conn = storage::open_profile_db(&vault)?;
            let query = args
                .get("query")
                .and_then(Value::as_str)
                .unwrap_or("")
                .trim()
                .to_ascii_lowercase();
            let notes: Vec<_> = storage::list_notes(&conn, &vault)?
                .into_iter()
                .filter(|n| {
                    query.is_empty()
                        || n.title.to_ascii_lowercase().contains(&query)
                        || n.content.to_ascii_lowercase().contains(&query)
                        || n.folder.to_ascii_lowercase().contains(&query)
                })
                .collect();
            Ok(json!({ "workspace": profile.name, "notes": notes }))
        }
        "phour_create_note" => {
            let title = args
                .get("title")
                .and_then(Value::as_str)
                .map(str::trim)
                .filter(|s| !s.is_empty())
                .ok_or_else(|| "Missing required 'title' string.".to_string())?;
            let profile = resolve_profile(ws)?;
            let vault = PathBuf::from(&profile.vault_path);
            let conn = storage::open_profile_db(&vault)?;
            let note = storage::create_note(
                &conn,
                &vault,
                CreateNoteInput {
                    title: title.to_string(),
                    content: args.get("content").and_then(Value::as_str).map(String::from),
                    extension: args.get("extension").and_then(Value::as_str).map(String::from),
                    color: None,
                    folder: args.get("folder").and_then(Value::as_str).map(String::from),
                    pinned: Some(false),
                    is_sticky: args.get("isSticky").and_then(Value::as_bool),
                },
            )?;
            Ok(json!({ "workspace": profile.name, "note": note }))
        }
        _ => Err(format!("Unknown tool: {}", name)),
    }
}

fn handle_request(req: &Value) -> Option<Value> {
    let id = req.get("id").cloned();
    let method = req.get("method").and_then(Value::as_str).unwrap_or("");
    let params = req.get("params").unwrap_or(&Value::Null);

    // Notifications have no id and expect no response
    if id.is_none() || method == "notifications/initialized" {
        return None;
    }

    let req_id = id.unwrap();
    let response = match method {
        "initialize" => json!({
            "jsonrpc": "2.0",
            "id": req_id,
            "result": {
                "protocolVersion": PROTOCOL_VERSION,
                "capabilities": {
                    "tools": {}
                },
                "serverInfo": {
                    "name": "phour-mcp",
                    "version": SERVER_VERSION
                }
            }
        }),
        "ping" => json!({
            "jsonrpc": "2.0",
            "id": req_id,
            "result": {}
        }),
        "tools/list" => json!({
            "jsonrpc": "2.0",
            "id": req_id,
            "result": {
                "tools": tool_definitions()
            }
        }),
        "tools/call" => {
            let tool_name = params.get("name").and_then(Value::as_str).unwrap_or("");
            let args = params.get("arguments").unwrap_or(&Value::Null);
            match call_tool(tool_name, args) {
                Ok(payload) => json!({
                    "jsonrpc": "2.0",
                    "id": req_id,
                    "result": {
                        "content": [{
                            "type": "text",
                            "text": serde_json::to_string_pretty(&payload).unwrap_or_else(|_| "{}".to_string())
                        }],
                        "isError": false
                    }
                }),
                Err(msg) => json!({
                    "jsonrpc": "2.0",
                    "id": req_id,
                    "result": {
                        "content": [{
                            "type": "text",
                            "text": msg
                        }],
                        "isError": true
                    }
                }),
            }
        }
        _ => json!({
            "jsonrpc": "2.0",
            "id": req_id,
            "error": {
                "code": -32601,
                "message": format!("Method not found: {}", method)
            }
        }),
    };

    Some(response)
}

fn main() {
    let stdin = io::stdin();
    let stdout = io::stdout();
    let mut out = io::BufWriter::new(stdout.lock());

    for line in stdin.lock().lines() {
        let Ok(raw) = line else { break };
        let trimmed = raw.trim();
        if trimmed.is_empty() {
            continue;
        }
        match serde_json::from_str::<Value>(trimmed) {
            Ok(req) => {
                if let Some(resp) = handle_request(&req) {
                    if let Ok(encoded) = serde_json::to_string(&resp) {
                        let _ = writeln!(out, "{}", encoded);
                        let _ = out.flush();
                    }
                }
            }
            Err(err) => {
                let parse_err = json!({
                    "jsonrpc": "2.0",
                    "id": Value::Null,
                    "error": {
                        "code": -32700,
                        "message": format!("Invalid JSON: {}", err)
                    }
                });
                if let Ok(encoded) = serde_json::to_string(&parse_err) {
                    let _ = writeln!(out, "{}", encoded);
                    let _ = out.flush();
                }
            }
        }
    }
}
