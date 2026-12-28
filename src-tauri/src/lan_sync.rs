use crate::models::{CreateFocusSessionInput, CreateHabitInput, CreateNoteInput, CreateTaskInput};
use crate::storage;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::io::{BufRead, BufReader, Read, Write};
use std::net::{TcpListener, TcpStream, UdpSocket};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, OnceLock};
use std::time::Duration;
use tauri::AppHandle;
use uuid::Uuid;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LanSyncStatus {
    pub running: bool,
    pub url: String,
    pub pin: String,
    pub workspace_name: String,
    pub pairing_uri: String,
}

struct RunningServer {
    stop_flag: Arc<AtomicBool>,
    status: LanSyncStatus,
}

static LAN_SERVER: OnceLock<Mutex<Option<RunningServer>>> = OnceLock::new();

fn server_slot() -> &'static Mutex<Option<RunningServer>> {
    LAN_SERVER.get_or_init(|| Mutex::new(None))
}

fn detect_local_ipv4() -> String {
    if let Ok(sock) = UdpSocket::bind("0.0.0.0:0") {
        if sock.connect("192.168.1.1:80").is_ok() || sock.connect("8.8.8.8:80").is_ok() {
            if let Ok(addr) = sock.local_addr() {
                if addr.ip().is_ipv4() && !addr.ip().is_loopback() {
                    return addr.ip().to_string();
                }
            }
        }
    }
    "127.0.0.1".to_string()
}

fn generate_pin() -> String {
    let raw = Uuid::new_v4().as_u128();
    format!("{:06}", (raw % 900_000) + 100_000)
}

pub fn get_status() -> LanSyncStatus {
    if let Ok(guard) = server_slot().lock() {
        if let Some(running) = guard.as_ref() {
            return running.status.clone();
        }
    }
    LanSyncStatus {
        running: false,
        url: String::new(),
        pin: String::new(),
        workspace_name: String::new(),
        pairing_uri: String::new(),
    }
}

pub fn stop_server() -> LanSyncStatus {
    if let Ok(mut guard) = server_slot().lock() {
        if let Some(running) = guard.take() {
            running.stop_flag.store(true, Ordering::SeqCst);
        }
    }
    get_status()
}

pub fn start_server(
    app: Option<AppHandle>,
    vault_path: PathBuf,
    workspace_name: String,
) -> Result<LanSyncStatus, String> {
    if let Ok(guard) = server_slot().lock() {
        if let Some(existing) = guard.as_ref() {
            return Ok(existing.status.clone());
        }
    }

    let listener = TcpListener::bind("0.0.0.0:0")
        .map_err(|e| format!("Failed binding local Wi-Fi sync port: {}", e))?;
    listener
        .set_nonblocking(true)
        .map_err(|e| format!("Failed configuring LAN socket: {}", e))?;
    let port = listener
        .local_addr()
        .map_err(|e| e.to_string())?
        .port();
    let ip = detect_local_ipv4();
    let pin = generate_pin();
    let url = format!("http://{}:{}", ip, port);
    let pairing_uri = format!("phour-lan://pair?url={}&pin={}", url, pin);

    let status = LanSyncStatus {
        running: true,
        url: url.clone(),
        pin: pin.clone(),
        workspace_name: workspace_name.clone(),
        pairing_uri,
    };

    let stop_flag = Arc::new(AtomicBool::new(false));
    let stop_for_thread = Arc::clone(&stop_flag);
    let pin_for_thread = pin.clone();
    let ws_for_thread = workspace_name.clone();

    std::thread::spawn(move || {
        while !stop_for_thread.load(Ordering::Relaxed) {
            match listener.accept() {
                Ok((stream, _)) => {
                    let _ = stream.set_nonblocking(false);
                    let _ = stream.set_read_timeout(Some(Duration::from_secs(5)));
                    let _ = stream.set_write_timeout(Some(Duration::from_secs(5)));
                    handle_connection(
                        stream,
                        &vault_path,
                        &ws_for_thread,
                        &pin_for_thread,
                        app.as_ref(),
                    );
                }
                Err(ref e) if e.kind() == std::io::ErrorKind::WouldBlock => {
                    std::thread::sleep(Duration::from_millis(60));
                }
                Err(_) => break,
            }
        }
    });

    if let Ok(mut guard) = server_slot().lock() {
        *guard = Some(RunningServer {
            stop_flag,
            status: status.clone(),
        });
    }

    Ok(status)
}

fn write_json_response(stream: &mut TcpStream, status_line: &str, body: &Value) {
    let payload = serde_json::to_string(body).unwrap_or_else(|_| "{}".to_string());
    let resp = format!(
        "HTTP/1.1 {}\r\n\
         Content-Type: application/json; charset=utf-8\r\n\
         Access-Control-Allow-Origin: *\r\n\
         Access-Control-Allow-Methods: GET, POST, OPTIONS\r\n\
         Access-Control-Allow-Headers: Content-Type, X-Phour-Pin\r\n\
         Content-Length: {}\r\n\
         Connection: close\r\n\r\n{}",
        status_line,
        payload.len(),
        payload
    );
    let _ = stream.write_all(resp.as_bytes());
    let _ = stream.flush();
}

fn handle_connection(
    mut stream: TcpStream,
    vault_path: &Path,
    workspace_name: &str,
    expected_pin: &str,
    app: Option<&AppHandle>,
) {
    let mut reader = BufReader::new(match stream.try_clone() {
        Ok(s) => s,
        Err(_) => return,
    });

    let mut request_line = String::new();
    if reader.read_line(&mut request_line).is_err() || request_line.trim().is_empty() {
        return;
    }
    let parts: Vec<&str> = request_line.split_whitespace().collect();
    if parts.len() < 2 {
        return;
    }
    let method = parts[0];
    let raw_target = parts[1];

    let mut content_length: usize = 0;
    let mut header_pin: Option<String> = None;
    loop {
        let mut line = String::new();
        if reader.read_line(&mut line).is_err() {
            return;
        }
        let trimmed = line.trim();
        if trimmed.is_empty() {
            break;
        }
        if let Some((k, v)) = trimmed.split_once(':') {
            let kl = k.trim().to_ascii_lowercase();
            let val = v.trim();
            if kl == "content-length" {
                content_length = val.parse().unwrap_or(0).min(2 * 1024 * 1024);
            } else if kl == "x-phour-pin" {
                header_pin = Some(val.to_string());
            }
        }
    }

    if method == "OPTIONS" {
        write_json_response(&mut stream, "200 OK", &json!({ "ok": true }));
        return;
    }

    let (path, query) = raw_target
        .split_once('?')
        .unwrap_or((raw_target, ""));

    if path == "/health" {
        write_json_response(
            &mut stream,
            "200 OK",
            &json!({ "ok": true, "app": "phour-desktop", "workspace": workspace_name }),
        );
        return;
    }

    // Check pairing PIN from header or ?pin=
    let query_pin = query.split('&').find_map(|pair| {
        let (k, v) = pair.split_once('=')?;
        if k == "pin" {
            Some(v.to_string())
        } else {
            None
        }
    });
    let supplied_pin = header_pin.or(query_pin).unwrap_or_default();
    if supplied_pin != expected_pin {
        write_json_response(
            &mut stream,
            "401 Unauthorized",
            &json!({ "error": "Invalid or missing pairing PIN" }),
        );
        return;
    }

    let conn = match storage::open_profile_db(vault_path) {
        Ok(c) => c,
        Err(e) => {
            write_json_response(
                &mut stream,
                "500 Internal Server Error",
                &json!({ "error": e }),
            );
            return;
        }
    };

    if method == "GET" && path == "/api/lan-sync/snapshot" {
        let tasks = storage::list_tasks(&conn).unwrap_or_default();
        let habits = storage::list_habits(&conn).unwrap_or_default();
        let sessions = storage::list_focus_sessions(&conn).unwrap_or_default();
        let notes = storage::list_notes(&conn, vault_path).unwrap_or_default();
        write_json_response(
            &mut stream,
            "200 OK",
            &json!({
                "workspace": workspace_name,
                "tasks": tasks,
                "habits": habits,
                "sessions": sessions,
                "notes": notes,
            }),
        );
        return;
    }

    if method == "POST" && path == "/api/lan-sync/merge" {
        let mut body_bytes = vec![0u8; content_length];
        if content_length > 0 && reader.read_exact(&mut body_bytes).is_err() {
            write_json_response(
                &mut stream,
                "400 Bad Request",
                &json!({ "error": "Failed reading request body" }),
            );
            return;
        }
        let body: Value = serde_json::from_slice(&body_bytes).unwrap_or_else(|_| json!({}));
        let existing_tasks = storage::list_tasks(&conn).unwrap_or_default();
        let existing_habits = storage::list_habits(&conn).unwrap_or_default();

        let mut added_tasks = 0usize;
        if let Some(arr) = body.get("tasks").and_then(|v| v.as_array()) {
            for item in arr {
                let title = item.get("title").and_then(|v| v.as_str()).unwrap_or("").trim();
                if title.is_empty() {
                    continue;
                }
                let already = existing_tasks
                    .iter()
                    .any(|t| t.title.eq_ignore_ascii_case(title));
                if !already {
                    let _ = storage::create_task(
                        &conn,
                        CreateTaskInput {
                            title: title.to_string(),
                            description: item.get("description").and_then(|v| v.as_str()).map(String::from),
                            priority: item.get("priority").and_then(|v| v.as_str()).map(String::from),
                            due_date: item.get("dueDate").and_then(|v| v.as_str()).map(String::from),
                            due_time: item.get("dueTime").and_then(|v| v.as_str()).map(String::from),
                            tag_ids: None,
                            estimated_duration: None,
                            notes: None,
                            recurrence: item.get("recurrence").and_then(|v| v.as_str()).map(String::from),
                            linked_note_id: None,
                        },
                    );
                    added_tasks += 1;
                }
            }
        }

        let mut added_habits = 0usize;
        let mut updated_habits = 0usize;
        if let Some(arr) = body.get("habits").and_then(|v| v.as_array()) {
            for item in arr {
                let title = item.get("title").and_then(|v| v.as_str()).unwrap_or("").trim();
                if title.is_empty() {
                    continue;
                }
                let incoming_dates: Vec<String> = item
                    .get("completedDates")
                    .and_then(|v| v.as_array())
                    .map(|dates| {
                        dates
                            .iter()
                            .filter_map(|d| d.as_str().map(String::from))
                            .collect()
                    })
                    .unwrap_or_default();

                if let Some(existing) = existing_habits
                    .iter()
                    .find(|h| h.title.eq_ignore_ascii_case(title))
                {
                    if storage::merge_habit_dates(&conn, &existing.id, &incoming_dates)
                        .unwrap_or(false)
                    {
                        updated_habits += 1;
                    }
                } else if let Ok(created) = storage::create_habit(
                    &conn,
                    CreateHabitInput {
                        title: title.to_string(),
                        frequency: item
                            .get("frequency")
                            .and_then(|v| v.as_str())
                            .map(String::from),
                    },
                ) {
                    let _ = storage::merge_habit_dates(&conn, &created.id, &incoming_dates);
                    added_habits += 1;
                }
            }
        }

        let mut added_sessions = 0usize;
        if let Some(arr) = body.get("sessions").and_then(|v| v.as_array()) {
            let existing_sessions = storage::list_focus_sessions(&conn).unwrap_or_default();
            for item in arr {
                let duration = item
                    .get("durationSeconds")
                    .or_else(|| item.get("duration"))
                    .and_then(|v| v.as_i64())
                    .unwrap_or(0);
                let completed_at = item
                    .get("completedAt")
                    .or_else(|| item.get("endedAt"))
                    .and_then(|v| v.as_str())
                    .unwrap_or("")
                    .trim();
                if duration <= 0 || completed_at.is_empty() {
                    continue;
                }
                let already = existing_sessions.iter().any(|s| {
                    s.ended_at.as_deref() == Some(completed_at) || s.started_at == completed_at
                });
                if !already {
                    let _ = storage::create_focus_session(
                        &conn,
                        CreateFocusSessionInput {
                            duration,
                            completed: true,
                            started_at: completed_at.to_string(),
                            ended_at: Some(completed_at.to_string()),
                        },
                    );
                    added_sessions += 1;
                }
            }
        }

        let mut added_notes = 0usize;
        if let Some(arr) = body.get("notes").and_then(|v| v.as_array()) {
            let existing_notes = storage::list_notes(&conn, vault_path).unwrap_or_default();
            for item in arr {
                let title = item.get("title").and_then(|v| v.as_str()).unwrap_or("").trim();
                let content = item.get("content").and_then(|v| v.as_str()).unwrap_or("");
                if title.is_empty() || content.len() > 200_000 {
                    continue;
                }
                let already = existing_notes
                    .iter()
                    .any(|n| n.title.eq_ignore_ascii_case(title));
                if !already {
                    let _ = storage::create_note(
                        &conn,
                        vault_path,
                        CreateNoteInput {
                            title: title.to_string(),
                            content: Some(content.to_string()),
                            extension: Some("md".to_string()),
                            color: None,
                            folder: Some("Mobile".to_string()),
                            pinned: item.get("pinned").and_then(|v| v.as_bool()),
                            is_sticky: Some(false),
                        },
                    );
                    added_notes += 1;
                }
            }
        }

        if (added_tasks > 0 || added_habits > 0 || updated_habits > 0 || added_notes > 0 || added_sessions > 0) && app.is_some() {
            if let Some(handle) = app {
                crate::widgets::broadcast_data_change(handle, "all");
            }
        }

        let tasks = storage::list_tasks(&conn).unwrap_or_default();
        let habits = storage::list_habits(&conn).unwrap_or_default();
        let notes = storage::list_notes(&conn, vault_path).unwrap_or_default();
        let sessions = storage::list_focus_sessions(&conn).unwrap_or_default();
        write_json_response(
            &mut stream,
            "200 OK",
            &json!({
                "ok": true,
                "addedTasks": added_tasks,
                "addedHabits": added_habits,
                "updatedHabits": updated_habits,
                "addedNotes": added_notes,
                "addedSessions": added_sessions,
                "tasks": tasks,
                "habits": habits,
                "notes": notes,
                "sessions": sessions,
            }),
        );
        return;
    }

    write_json_response(&mut stream, "404 Not Found", &json!({ "error": "Not found" }));
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn lan_sync_server_serves_health_and_enforces_pin_auth() {
        let vault = std::env::temp_dir().join(format!("phour-lan-test-{}", Uuid::new_v4()));
        std::fs::create_dir_all(&vault).expect("vault");
        let _ = storage::open_profile_db(&vault).expect("db");

        let status = start_server(None, vault.clone(), "TestWS".to_string()).expect("start");
        assert!(status.running);
        assert_eq!(status.pin.len(), 6);

        let port = status.url.rsplit(':').next().unwrap();
        let addr = format!("127.0.0.1:{}", port);

        // 1. /health returns 200 OK
        {
            let mut s = TcpStream::connect(&addr).expect("connect health");
            s.write_all(b"GET /health HTTP/1.1\r\nHost: localhost\r\n\r\n")
                .expect("write");
            let mut resp = String::new();
            s.read_to_string(&mut resp).expect("read");
            assert!(resp.starts_with("HTTP/1.1 200 OK"));
            assert!(resp.contains("TestWS"));
        }

        // 2. /api/lan-sync/snapshot without PIN returns 401
        {
            let mut s = TcpStream::connect(&addr).expect("connect unauth");
            s.write_all(b"GET /api/lan-sync/snapshot HTTP/1.1\r\nHost: localhost\r\n\r\n")
                .expect("write");
            let mut resp = String::new();
            s.read_to_string(&mut resp).expect("read");
            assert!(resp.starts_with("HTTP/1.1 401 Unauthorized"));
        }

        // 3. /api/lan-sync/snapshot with valid PIN returns 200
        {
            let mut s = TcpStream::connect(&addr).expect("connect auth");
            let req = format!(
                "GET /api/lan-sync/snapshot HTTP/1.1\r\nHost: localhost\r\nX-Phour-Pin: {}\r\n\r\n",
                status.pin
            );
            s.write_all(req.as_bytes()).expect("write");
            let mut resp = String::new();
            s.read_to_string(&mut resp).expect("read");
            assert!(resp.starts_with("HTTP/1.1 200 OK"));
            assert!(resp.contains("\"tasks\""));
        }

        // 4. POST /api/lan-sync/merge merges tasks, habits (+ dates), sessions, and notes into the vault
        {
            let payload = serde_json::to_string(&json!({
                "tasks": [{ "title": "Mobile LAN Task", "priority": "high" }],
                "habits": [{ "title": "Evening Walk", "frequency": "daily", "completedDates": ["2026-12-28"] }],
                "notes": [{ "title": "Phone Idea", "content": "# Captured offline", "pinned": true }],
                "sessions": [{ "durationSeconds": 1500, "completedAt": "2026-12-28T10:00:00Z" }]
            }))
            .unwrap();
            let mut s = TcpStream::connect(&addr).expect("connect merge");
            let req = format!(
                "POST /api/lan-sync/merge HTTP/1.1\r\nHost: localhost\r\nX-Phour-Pin: {}\r\nContent-Type: application/json\r\nContent-Length: {}\r\n\r\n{}",
                status.pin,
                payload.len(),
                payload
            );
            s.write_all(req.as_bytes()).expect("write merge");
            let mut resp = String::new();
            s.read_to_string(&mut resp).expect("read merge");
            assert!(resp.starts_with("HTTP/1.1 200 OK"));
            assert!(resp.contains("\"addedTasks\":1"));
            assert!(resp.contains("\"addedHabits\":1"));
            assert!(resp.contains("\"addedNotes\":1"));
            assert!(resp.contains("\"addedSessions\":1"));
            assert!(resp.contains("2026-12-28"));
            assert!(resp.contains("Phone Idea"));
        }

        let stopped = stop_server();
        assert!(!stopped.running);
        let _ = std::fs::remove_dir_all(&vault);
    }
}
