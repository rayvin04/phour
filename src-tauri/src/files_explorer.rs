use crate::models::FsEntry;
use chrono::{DateTime, Utc};
use std::fs;
use std::path::Path;

pub fn list_directory(dir_path: &str) -> Result<Vec<FsEntry>, String> {
    let path = Path::new(dir_path);
    if !path.exists() || !path.is_dir() {
        return Err(format!("Directory does not exist: {}", dir_path));
    }

    let mut entries: Vec<FsEntry> = Vec::new();
    let read_dir = fs::read_dir(path).map_err(|e| format!("Failed reading directory: {}", e))?;

    for item in read_dir.flatten() {
        let entry_path = item.path();
        let name = item.file_name().to_string_lossy().to_string();

        // Hide internal Phour metadata & OS noise files
        if name.starts_with('.') || name.eq_ignore_ascii_case("desktop.ini") || name.eq_ignore_ascii_case("thumbs.db") {
            continue;
        }

        let meta = match item.metadata() {
            Ok(m) => m,
            Err(_) => continue,
        };
        let is_dir = meta.is_dir();
        let extension = if is_dir {
            String::new()
        } else {
            entry_path
                .extension()
                .and_then(|e| e.to_str())
                .unwrap_or("")
                .to_ascii_lowercase()
        };

        let modified_at = meta.modified().ok().map(|t| {
            let dt: DateTime<Utc> = t.into();
            dt.to_rfc3339()
        });

        let editable_in_phour = matches!(
            extension.as_str(),
            "md" | "markdown"
                | "txt"
                | "json"
                | "csv"
                | "log"
                | "yaml"
                | "yml"
                | "toml"
                | "html"
                | "htm"
                | "css"
                | "scss"
                | "js"
                | "mjs"
                | "cjs"
                | "ts"
                | "tsx"
                | "jsx"
                | "py"
                | "rs"
                | "go"
                | "java"
                | "c"
                | "cpp"
                | "h"
                | "xml"
                | "sql"
                | "sh"
                | "ps1"
                | "bat"
                | "ini"
                | "env"
                | "cfg"
                | "conf"
        );
        let readable_docx = extension == "docx";

        entries.push(FsEntry {
            name,
            path: entry_path.to_string_lossy().to_string(),
            is_dir,
            extension,
            size: if is_dir { 0 } else { meta.len() },
            modified_at,
            editable_in_phour,
            readable_docx,
        });
    }

    entries.sort_by(|a, b| {
        b.is_dir
            .cmp(&a.is_dir)
            .then_with(|| a.name.to_ascii_lowercase().cmp(&b.name.to_ascii_lowercase()))
    });

    Ok(entries)
}

pub fn read_text_file(file_path: &str) -> Result<String, String> {
    let path = Path::new(file_path);
    let meta = fs::metadata(path).map_err(|e| format!("Cannot access file: {}", e))?;
    if meta.len() > 5 * 1024 * 1024 {
        return Err("File is larger than 5 MB; open it in an external editor instead.".to_string());
    }
    fs::read_to_string(path).map_err(|e| format!("Failed reading file as UTF-8 text: {}", e))
}

pub fn write_text_file(file_path: &str, content: &str) -> Result<(), String> {
    fs::write(Path::new(file_path), content).map_err(|e| format!("Failed saving file: {}", e))
}

pub fn read_file_data_url(file_path: &str) -> Result<String, String> {
    let path = Path::new(file_path);
    let meta = fs::metadata(path).map_err(|e| format!("Cannot access file: {}", e))?;
    if meta.len() > 25 * 1024 * 1024 {
        return Err("File is larger than 25 MB; open it in an external app instead.".to_string());
    }
    let ext = path
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("")
        .to_ascii_lowercase();
    let mime = match ext.as_str() {
        "png" => "image/png",
        "jpg" | "jpeg" => "image/jpeg",
        "webp" => "image/webp",
        "gif" => "image/gif",
        "svg" => "image/svg+xml",
        "bmp" => "image/bmp",
        "ico" => "image/x-icon",
        "avif" => "image/avif",
        "pdf" => "application/pdf",
        "mp3" => "audio/mpeg",
        "wav" => "audio/wav",
        "ogg" => "audio/ogg",
        "m4a" => "audio/mp4",
        "flac" => "audio/flac",
        "mp4" => "video/mp4",
        "webm" => "video/webm",
        "mov" => "video/quicktime",
        _ => return Err(format!("Inline preview is not supported for .{} files", ext)),
    };
    let bytes = fs::read(path).map_err(|e| format!("Failed reading file: {}", e))?;
    Ok(format!("data:{};base64,{}", mime, encode_base64(&bytes)))
}

fn encode_base64(input: &[u8]) -> String {
    const TABLE: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut out = String::with_capacity((input.len() + 2) / 3 * 4);
    for chunk in input.chunks(3) {
        let b0 = chunk[0] as usize;
        let b1 = if chunk.len() > 1 { chunk[1] as usize } else { 0 };
        let b2 = if chunk.len() > 2 { chunk[2] as usize } else { 0 };
        out.push(TABLE[b0 >> 2] as char);
        out.push(TABLE[((b0 & 0x03) << 4) | (b1 >> 4)] as char);
        if chunk.len() > 1 {
            out.push(TABLE[((b1 & 0x0f) << 2) | (b2 >> 6)] as char);
        } else {
            out.push('=');
        }
        if chunk.len() > 2 {
            out.push(TABLE[b2 & 0x3f] as char);
        } else {
            out.push('=');
        }
    }
    out
}
