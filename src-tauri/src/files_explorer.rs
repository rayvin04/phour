use crate::models::FsEntry;
use chrono::{DateTime, Utc};
use std::fs;
use std::path::{Path, PathBuf};

/// Reject access to high-risk OS credential stores and system directories.
pub fn ensure_safe_path(raw_path: &str) -> Result<PathBuf, String> {
    let canonical = fs::canonicalize(Path::new(raw_path))
        .map_err(|e| format!("Cannot resolve path: {}", e))?;
    let normalized = canonical
        .to_string_lossy()
        .replace('\\', "/")
        .to_ascii_lowercase();

    const BLOCKED_SEGMENTS: &[&str] = &[
        "/.ssh/",
        "/.aws/",
        "/.gnupg/",
        "/.kube/",
        "/.azure/",
        "/appdata/local/google/chrome/user data/",
        "/appdata/local/microsoft/edge/user data/",
        "/windows/system32/",
        "/windows/syswow64/",
    ];
    const BLOCKED_FILES: &[&str] = &[".npmrc", ".netrc", ".git-credentials", "id_rsa", "id_ed25519"];

    let with_slash = format!("{}/", normalized.trim_end_matches('/'));
    if BLOCKED_SEGMENTS.iter().any(|seg| with_slash.contains(seg)) {
        return Err("Access to protected system or credential folders is blocked for safety.".to_string());
    }
    if let Some(name) = canonical.file_name().and_then(|n| n.to_str()) {
        let lower_name = name.to_ascii_lowercase();
        if BLOCKED_FILES.iter().any(|b| lower_name == *b) {
            return Err("Access to protected credential files is blocked for safety.".to_string());
        }
    }
    Ok(canonical)
}

pub fn list_directory(dir_path: &str) -> Result<Vec<FsEntry>, String> {
    let path = ensure_safe_path(dir_path)?;
    if !path.is_dir() {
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
    let path = ensure_safe_path(file_path)?;
    let meta = fs::metadata(&path).map_err(|e| format!("Cannot access file: {}", e))?;
    if meta.len() > 5 * 1024 * 1024 {
        return Err("File is larger than 5 MB; open it in an external editor instead.".to_string());
    }
    fs::read_to_string(&path).map_err(|e| format!("Failed reading file as UTF-8 text: {}", e))
}

pub fn write_text_file(
    file_path: &str,
    content: &str,
    allowed_roots: &[PathBuf],
    allowed_files: &[PathBuf],
) -> Result<(), String> {
    let path = ensure_safe_path(file_path)?;
    let ext = path
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("")
        .to_ascii_lowercase();
    if matches!(ext.as_str(), "exe" | "dll" | "msi" | "lnk" | "scr" | "com" | "sys") {
        return Err("Writing executable or binary system files from Phour is blocked.".to_string());
    }

    let in_allowed_root = allowed_roots.iter().any(|root| {
        fs::canonicalize(root)
            .map(|c_root| path.starts_with(&c_root))
            .unwrap_or(false)
    });
    let is_allowed_file = allowed_files.iter().any(|f| {
        fs::canonicalize(f)
            .map(|c_file| path == c_file)
            .unwrap_or(false)
    });

    if !in_allowed_root && !is_allowed_file {
        return Err(
            "Writing is restricted to files inside a Phour vault, mounted folder, or opened PC file."
                .to_string(),
        );
    }

    fs::write(&path, content).map_err(|e| format!("Failed saving file: {}", e))
}

pub fn read_file_data_url(file_path: &str) -> Result<String, String> {
    let path = ensure_safe_path(file_path)?;
    let meta = fs::metadata(&path).map_err(|e| format!("Cannot access file: {}", e))?;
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
    let mut out = String::with_capacity(input.len().div_ceil(3) * 4);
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

#[cfg(test)]
mod tests {
    use super::*;
    use uuid::Uuid;

    #[test]
    fn write_text_file_enforces_allowed_roots_and_blocks_executables() {
        let base = std::env::temp_dir().join(format!("phour-fs-test-{}", Uuid::new_v4()));
        let allowed_dir = base.join("allowed");
        let outside_dir = base.join("outside");
        fs::create_dir_all(&allowed_dir).expect("create allowed");
        fs::create_dir_all(&outside_dir).expect("create outside");

        let ok_file = allowed_dir.join("notes.txt");
        let exe_file = allowed_dir.join("evil.exe");
        let outside_file = outside_dir.join("secret.txt");
        fs::write(&ok_file, "initial").expect("seed ok");
        fs::write(&exe_file, "stub").expect("seed exe");
        fs::write(&outside_file, "do-not-touch").expect("seed outside");

        // Writing inside allowed root succeeds
        write_text_file(
            ok_file.to_str().unwrap(),
            "updated",
            std::slice::from_ref(&allowed_dir),
            &[],
        )
        .expect("write inside allowed root");
        assert_eq!(fs::read_to_string(&ok_file).unwrap(), "updated");

        // Writing executable inside allowed root is blocked
        let exe_res = write_text_file(
            exe_file.to_str().unwrap(),
            "bad",
            std::slice::from_ref(&allowed_dir),
            &[],
        );
        assert!(exe_res.is_err());

        // Writing outside allowed root is blocked unless explicitly in allowed_files
        let out_res = write_text_file(
            outside_file.to_str().unwrap(),
            "hacked",
            std::slice::from_ref(&allowed_dir),
            &[],
        );
        assert!(out_res.is_err());
        assert_eq!(fs::read_to_string(&outside_file).unwrap(), "do-not-touch");

        // Explicitly allowed file succeeds
        write_text_file(
            outside_file.to_str().unwrap(),
            "authorized",
            std::slice::from_ref(&allowed_dir),
            std::slice::from_ref(&outside_file),
        )
        .expect("write explicitly allowed file");
        assert_eq!(fs::read_to_string(&outside_file).unwrap(), "authorized");

        let _ = fs::remove_dir_all(&base);
    }

    #[test]
    fn ensure_safe_path_blocks_credential_filenames() {
        let base = std::env::temp_dir().join(format!("phour-sec-test-{}", Uuid::new_v4()));
        fs::create_dir_all(&base).expect("create dir");
        let npmrc = base.join(".npmrc");
        fs::write(&npmrc, "//registry.npmjs.org/:_authToken=secret").expect("seed npmrc");

        let res = ensure_safe_path(npmrc.to_str().unwrap());
        assert!(res.is_err());

        let _ = fs::remove_dir_all(&base);
    }

    #[test]
    fn list_directory_hides_dotfiles_and_sorts_dirs_first() {
        let base = std::env::temp_dir().join(format!("phour-list-test-{}", Uuid::new_v4()));
        fs::create_dir_all(base.join("zeta-folder")).expect("dir");
        fs::write(base.join(".hidden"), "x").expect("hidden");
        fs::write(base.join("alpha.md"), "hi").expect("md");
        fs::write(base.join("beta.ts"), "export {}").expect("ts");

        let items = list_directory(base.to_str().unwrap()).expect("list");
        assert_eq!(items.len(), 3);
        assert!(items[0].is_dir);
        assert_eq!(items[0].name, "zeta-folder");
        assert_eq!(items[1].name, "alpha.md");
        assert!(items[1].editable_in_phour);
        assert_eq!(items[2].name, "beta.ts");
        assert!(items[2].editable_in_phour);

        let _ = fs::remove_dir_all(&base);
    }
}
