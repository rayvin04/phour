use chrono::Utc;
use directories::ProjectDirs;
use serde::Serialize;
use std::fs::{self, OpenOptions};
use std::io::Write;
use std::path::{Path, PathBuf};

const MAX_LOG_BYTES: u64 = 2 * 1024 * 1024; // 2 MiB rotation threshold

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DiagnosticsInfo {
    pub app_version: String,
    pub os: String,
    pub arch: String,
    pub log_dir: String,
    pub log_file: String,
    pub log_size_bytes: u64,
}

pub fn logs_dir() -> Result<PathBuf, String> {
    let proj = ProjectDirs::from("tech", "r4yv", "Phour")
        .ok_or_else(|| "Unable to resolve Phour app data directory".to_string())?;
    let dir = proj.data_local_dir().join("logs");
    fs::create_dir_all(&dir).map_err(|e| format!("Failed creating logs folder: {}", e))?;
    Ok(dir)
}

pub fn write_log_to(dir: &Path, level: &str, scope: &str, message: &str) {
    if fs::create_dir_all(dir).is_err() {
        return;
    }
    let active = dir.join("phour.log");
    if let Ok(meta) = fs::metadata(&active) {
        if meta.len() >= MAX_LOG_BYTES {
            let rotated = dir.join("phour.log.1");
            let _ = fs::remove_file(&rotated);
            let _ = fs::rename(&active, &rotated);
        }
    }
    if let Ok(mut file) = OpenOptions::new().create(true).append(true).open(&active) {
        let stamp = Utc::now().to_rfc3339();
        let clean = message.replace(['\r', '\n'], " ");
        let _ = writeln!(file, "[{}] [{}] [{}] {}", stamp, level, scope, clean);
    }
}

pub fn log_event(level: &str, scope: &str, message: &str) {
    if let Ok(dir) = logs_dir() {
        write_log_to(&dir, level, scope, message);
    }
}

pub fn get_diagnostics_info(version: &str) -> Result<DiagnosticsInfo, String> {
    let dir = logs_dir()?;
    let active = dir.join("phour.log");
    let size = fs::metadata(&active).map(|m| m.len()).unwrap_or(0);
    Ok(DiagnosticsInfo {
        app_version: version.to_string(),
        os: std::env::consts::OS.to_string(),
        arch: std::env::consts::ARCH.to_string(),
        log_dir: dir.to_string_lossy().to_string(),
        log_file: active.to_string_lossy().to_string(),
        log_size_bytes: size,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use uuid::Uuid;

    #[test]
    fn write_log_creates_and_sanitizes_newlines() {
        let dir = std::env::temp_dir().join(format!("phour-log-test-{}", Uuid::new_v4()));
        write_log_to(&dir, "INFO", "startup", "Line 1\nLine 2");
        let content = fs::read_to_string(dir.join("phour.log")).expect("read log");
        assert!(content.contains("[INFO] [startup] Line 1 Line 2"));
        assert_eq!(content.lines().count(), 1);
        let _ = fs::remove_dir_all(&dir);
    }
}
