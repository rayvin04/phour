use crate::models::{DiskUsageItem, DiskUsageReport, FsEntry, TextPreviewResult, ZipEntryItem};
use chrono::{DateTime, Utc};
use std::cmp::Ordering;
use std::collections::{BTreeMap, HashSet};
use std::fs::{self, File};
use std::io::{self, Read};
use std::path::{Component, Path, PathBuf};
use zip::ZipArchive;

/// Reject access to high-risk OS credential stores and system directories.
pub fn ensure_safe_path(raw_path: &str) -> Result<PathBuf, String> {
    let canonical = fs::canonicalize(Path::new(raw_path))
        .map_err(|e| format!("Cannot resolve path: {}", e))?;
    ensure_safe_canonical(&canonical)?;
    Ok(canonical)
}

fn ensure_safe_canonical(canonical: &Path) -> Result<(), String> {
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
    Ok(())
}

fn is_blocked_executable_ext(ext: &str) -> bool {
    matches!(ext, "exe" | "dll" | "msi" | "lnk" | "scr" | "com" | "sys" | "vbs" | "cmd")
}

fn is_editable_text_ext(ext: &str) -> bool {
    matches!(
        ext,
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
    )
}

fn assert_within_allowed_roots(canonical: &Path, allowed_roots: &[PathBuf]) -> Result<(), String> {
    let ok = allowed_roots.iter().any(|root| {
        fs::canonicalize(root)
            .map(|c_root| canonical.starts_with(&c_root))
            .unwrap_or(false)
    });
    if !ok {
        return Err(
            "File modifications are restricted to your Phour vaults and mounted folders."
                .to_string(),
        );
    }
    Ok(())
}

fn validate_single_name(name: &str) -> Result<String, String> {
    let trimmed = name.trim();
    if trimmed.is_empty() || trimmed == "." || trimmed == ".." {
        return Err("Name cannot be empty.".to_string());
    }
    if trimmed.contains(['/', '\\', ':', '*', '?', '"', '<', '>', '|', '\0']) {
        return Err("Name contains characters not allowed on Windows/macOS.".to_string());
    }
    if trimmed.ends_with('.') || trimmed.ends_with(' ') {
        return Err("Name cannot end with a dot or space.".to_string());
    }
    let upper = trimmed.to_ascii_uppercase();
    let stem = upper.split('.').next().unwrap_or("");
    if matches!(
        stem,
        "CON" | "PRN" | "AUX" | "NUL"
            | "COM1" | "COM2" | "COM3" | "COM4" | "COM5" | "COM6" | "COM7" | "COM8" | "COM9"
            | "LPT1" | "LPT2" | "LPT3" | "LPT4" | "LPT5" | "LPT6" | "LPT7" | "LPT8" | "LPT9"
    ) {
        return Err("That file name is reserved by Windows.".to_string());
    }
    Ok(trimmed.to_string())
}

/// Natural alphanumeric ordering inspired by rustyfiles (`rf-core/src/sort.rs`):
/// sorts "Chapter 2.md" before "Chapter 10.md" case-insensitively with zero heap allocations.
pub fn natural_cmp(a: &str, b: &str) -> Ordering {
    let ab = a.as_bytes();
    let bb = b.as_bytes();
    let (mut i, mut j) = (0usize, 0usize);

    while i < ab.len() && j < bb.len() {
        if ab[i].is_ascii_digit() && bb[j].is_ascii_digit() {
            let a_start = i;
            while i < ab.len() && ab[i].is_ascii_digit() {
                i += 1;
            }
            let b_start = j;
            while j < bb.len() && bb[j].is_ascii_digit() {
                j += 1;
            }
            let a_trim = trim_leading_zeros(&ab[a_start..i]);
            let b_trim = trim_leading_zeros(&bb[b_start..j]);
            match a_trim.len().cmp(&b_trim.len()) {
                Ordering::Equal => match a_trim.cmp(b_trim) {
                    Ordering::Equal => {
                        let raw_cmp = (i - a_start).cmp(&(j - b_start));
                        if raw_cmp != Ordering::Equal {
                            return raw_cmp;
                        }
                    }
                    other => return other,
                },
                other => return other,
            }
        } else {
            let ca = ab[i].to_ascii_lowercase();
            let cb = bb[j].to_ascii_lowercase();
            if ca != cb {
                return ca.cmp(&cb);
            }
            i += 1;
            j += 1;
        }
    }
    ab.len().cmp(&bb.len())
}

fn trim_leading_zeros(digits: &[u8]) -> &[u8] {
    let idx = digits.iter().position(|&b| b != b'0').unwrap_or(digits.len());
    &digits[idx..]
}

fn entry_from_path(entry_path: &Path, name: String, meta: &fs::Metadata) -> FsEntry {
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

    FsEntry {
        name,
        path: entry_path.to_string_lossy().to_string(),
        is_dir,
        editable_in_phour: !is_dir && is_editable_text_ext(&extension),
        readable_docx: !is_dir && extension == "docx",
        extension,
        size: if is_dir { 0 } else { meta.len() },
        modified_at,
    }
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
        if name.starts_with('.')
            || name.eq_ignore_ascii_case("desktop.ini")
            || name.eq_ignore_ascii_case("thumbs.db")
        {
            continue;
        }

        let meta = match item.metadata() {
            Ok(m) => m,
            Err(_) => continue,
        };
        entries.push(entry_from_path(&entry_path, name, &meta));
    }

    entries.sort_by(|a, b| {
        b.is_dir
            .cmp(&a.is_dir)
            .then_with(|| natural_cmp(&a.name, &b.name))
    });

    Ok(entries)
}

// ---------------------------------------------------------------------------
// Smart Filter & Async Recursive Subfolder Search (rf-core/namefilter.rs)
// ---------------------------------------------------------------------------

struct ParsedNameFilter {
    name_terms: Vec<String>,
    exts: Vec<String>,
    not_exts: Vec<String>,
}

fn expand_kind_exts(kind: &str) -> &'static [&'static str] {
    match kind {
        "image" | "images" | "img" | "photo" => {
            &["png", "jpg", "jpeg", "webp", "gif", "svg", "bmp", "ico", "avif"]
        }
        "doc" | "docs" | "document" => &["md", "markdown", "txt", "pdf", "docx", "doc", "csv", "xlsx"],
        "code" => &[
            "ts", "tsx", "js", "jsx", "rs", "py", "go", "java", "c", "cpp", "h", "css", "scss",
            "html", "json", "toml", "yaml", "yml", "sql", "sh", "ps1",
        ],
        "media" | "video" | "audio" => &["mp4", "webm", "mov", "mp3", "wav", "ogg", "m4a", "flac"],
        "archive" | "zip" => &["zip", "7z", "tar", "gz", "rar"],
        _ => &[],
    }
}

fn parse_name_filter(raw: &str) -> ParsedNameFilter {
    let mut exts = Vec::new();
    let mut not_exts = Vec::new();
    let mut name_terms = Vec::new();

    for word in raw.split_whitespace() {
        let lower = word.to_ascii_lowercase();
        if let Some(rest) = lower.strip_prefix("-ext:") {
            for e in rest.trim_start_matches('=').split([',', ';']) {
                let clean = e.trim().trim_start_matches(['*', '.']);
                if !clean.is_empty() && !not_exts.iter().any(|x| x == clean) {
                    not_exts.push(clean.to_string());
                }
            }
            continue;
        }
        if let Some(rest) = lower.strip_prefix("ext:") {
            for e in rest.trim_start_matches('=').split([',', ';']) {
                let clean = e.trim().trim_start_matches(['*', '.']);
                if !clean.is_empty() && !exts.iter().any(|x| x == clean) {
                    exts.push(clean.to_string());
                }
            }
            continue;
        }
        if let Some(rest) = lower.strip_prefix("kind:") {
            for k in rest.split([',', ';']) {
                for &ext in expand_kind_exts(k.trim()) {
                    if !exts.iter().any(|x| x == ext) {
                        exts.push(ext.to_string());
                    }
                }
            }
            continue;
        }
        name_terms.push(lower);
    }

    ParsedNameFilter {
        name_terms,
        exts,
        not_exts,
    }
}

fn wildcard_match(pattern: &str, text: &str) -> bool {
    let p: Vec<char> = pattern.chars().collect();
    let t: Vec<char> = text.chars().collect();
    let (mut pi, mut ti) = (0usize, 0usize);
    let mut star_pi: Option<usize> = None;
    let mut star_ti = 0usize;

    while ti < t.len() {
        if pi < p.len() && (p[pi] == '?' || p[pi] == t[ti]) {
            pi += 1;
            ti += 1;
        } else if pi < p.len() && p[pi] == '*' {
            star_pi = Some(pi);
            pi += 1;
            star_ti = ti;
        } else if let Some(sp) = star_pi {
            pi = sp + 1;
            star_ti += 1;
            ti = star_ti;
        } else {
            return false;
        }
    }
    while pi < p.len() && p[pi] == '*' {
        pi += 1;
    }
    pi == p.len()
}

fn matches_name_filter(filter: &ParsedNameFilter, name: &str, ext: &str, is_dir: bool) -> bool {
    if !filter.not_exts.is_empty() && !is_dir && filter.not_exts.iter().any(|e| e == ext) {
        return false;
    }
    if !filter.exts.is_empty() && (is_dir || !filter.exts.iter().any(|e| e == ext)) {
        return false;
    }
    if filter.name_terms.is_empty() {
        return true;
    }
    let lower_name = name.to_ascii_lowercase();
    filter.name_terms.iter().all(|term| {
        if term.contains('*') || term.contains('?') {
            wildcard_match(term, &lower_name)
        } else {
            lower_name.contains(term)
        }
    })
}

const SKIP_SEARCH_DIRS: &[&str] = &[
    "node_modules",
    ".git",
    "target",
    ".phour",
    "dist",
    ".next",
    "__pycache__",
    "$recycle.bin",
    "system volume information",
];

pub fn search_directory_recursive(
    root_dir: &str,
    query: &str,
    max_results: Option<usize>,
) -> Result<Vec<FsEntry>, String> {
    let root = ensure_safe_path(root_dir)?;
    if !root.is_dir() {
        return Err("Search folder does not exist.".to_string());
    }
    let trimmed = query.trim();
    if trimmed.is_empty() {
        return list_directory(root_dir);
    }

    let filter = parse_name_filter(trimmed);
    let limit = max_results.unwrap_or(250).clamp(1, 500);
    let mut results = Vec::new();
    let mut stack: Vec<(PathBuf, usize)> = vec![(root, 0)];
    let mut visited_dirs = 0usize;
    const MAX_DIRS_VISITED: usize = 6_000;
    const MAX_DEPTH: usize = 10;

    while let Some((dir, depth)) = stack.pop() {
        if results.len() >= limit || visited_dirs >= MAX_DIRS_VISITED {
            break;
        }
        visited_dirs += 1;
        let read_dir = match fs::read_dir(&dir) {
            Ok(rd) => rd,
            Err(_) => continue,
        };

        for item in read_dir.flatten() {
            if results.len() >= limit {
                break;
            }
            let entry_path = item.path();
            let name = item.file_name().to_string_lossy().to_string();
            if name.starts_with('.')
                || name.eq_ignore_ascii_case("desktop.ini")
                || name.eq_ignore_ascii_case("thumbs.db")
            {
                continue;
            }
            let meta = match item.metadata() {
                Ok(m) => m,
                Err(_) => continue,
            };
            let is_dir = meta.is_dir();
            if is_dir {
                let lower = name.to_ascii_lowercase();
                if SKIP_SEARCH_DIRS.iter().any(|s| *s == lower) {
                    continue;
                }
                // Skip symlinks/junctions to prevent directory loops
                if !meta.file_type().is_symlink() && depth < MAX_DEPTH {
                    stack.push((entry_path.clone(), depth + 1));
                }
            }
            let ext = if is_dir {
                String::new()
            } else {
                entry_path
                    .extension()
                    .and_then(|e| e.to_str())
                    .unwrap_or("")
                    .to_ascii_lowercase()
            };
            if matches_name_filter(&filter, &name, &ext, is_dir) {
                results.push(entry_from_path(&entry_path, name, &meta));
            }
        }
    }

    results.sort_by(|a, b| {
        b.is_dir
            .cmp(&a.is_dir)
            .then_with(|| natural_cmp(&a.name, &b.name))
    });
    Ok(results)
}

// ---------------------------------------------------------------------------
// Smart Text Decoding & Large File Head Preview (rf-core/textload.rs)
// ---------------------------------------------------------------------------

fn decode_text_bytes(bytes: &[u8]) -> (String, &'static str) {
    if bytes.starts_with(&[0xEF, 0xBB, 0xBF]) {
        return (String::from_utf8_lossy(&bytes[3..]).into_owned(), "UTF-8 BOM");
    }
    if bytes.starts_with(&[0xFF, 0xFE]) && bytes.len() >= 2 {
        let u16s: Vec<u16> = bytes[2..]
            .as_chunks::<2>()
            .0
            .iter()
            .map(|&c| u16::from_le_bytes(c))
            .collect();
        return (String::from_utf16_lossy(&u16s), "UTF-16 LE");
    }
    if bytes.starts_with(&[0xFE, 0xFF]) && bytes.len() >= 2 {
        let u16s: Vec<u16> = bytes[2..]
            .as_chunks::<2>()
            .0
            .iter()
            .map(|&c| u16::from_be_bytes(c))
            .collect();
        return (String::from_utf16_lossy(&u16s), "UTF-16 BE");
    }
    match std::str::from_utf8(bytes) {
        Ok(s) => (s.to_string(), "UTF-8"),
        Err(_) => {
            // Fallback Latin-1 / Windows-1252 readable decode so legacy logs never fail to open
            let decoded: String = bytes.iter().map(|&b| b as char).collect();
            (decoded, "ISO-8859-1")
        }
    }
}

pub fn read_text_file(file_path: &str) -> Result<String, String> {
    let res = read_text_file_smart(file_path)?;
    Ok(res.text)
}

pub fn read_text_file_smart(file_path: &str) -> Result<TextPreviewResult, String> {
    const FULL_READ_LIMIT: u64 = 5 * 1024 * 1024;
    const HEAD_PREVIEW_BYTES: usize = 256 * 1024;

    let path = ensure_safe_path(file_path)?;
    let meta = fs::metadata(&path).map_err(|e| format!("Cannot access file: {}", e))?;
    let total_bytes = meta.len();

    if total_bytes > FULL_READ_LIMIT {
        let mut file = File::open(&path).map_err(|e| format!("Failed opening file: {}", e))?;
        let mut buf = vec![0u8; HEAD_PREVIEW_BYTES];
        let n = file.read(&mut buf).map_err(|e| format!("Failed reading file: {}", e))?;
        buf.truncate(n);
        let (text, enc) = decode_text_bytes(&buf);
        return Ok(TextPreviewResult {
            text,
            encoding: enc.to_string(),
            truncated: true,
            total_bytes,
        });
    }

    let bytes = fs::read(&path).map_err(|e| format!("Failed reading file: {}", e))?;
    let (text, enc) = decode_text_bytes(&bytes);
    Ok(TextPreviewResult {
        text,
        encoding: enc.to_string(),
        truncated: false,
        total_bytes,
    })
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
    if is_blocked_executable_ext(&ext) {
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

fn mime_for_ext(ext: &str) -> Option<&'static str> {
    match ext {
        "png" => Some("image/png"),
        "jpg" | "jpeg" => Some("image/jpeg"),
        "webp" => Some("image/webp"),
        "gif" => Some("image/gif"),
        "svg" => Some("image/svg+xml"),
        "bmp" => Some("image/bmp"),
        "ico" => Some("image/x-icon"),
        "avif" => Some("image/avif"),
        "pdf" => Some("application/pdf"),
        "mp3" => Some("audio/mpeg"),
        "wav" => Some("audio/wav"),
        "ogg" => Some("audio/ogg"),
        "m4a" => Some("audio/mp4"),
        "flac" => Some("audio/flac"),
        "mp4" => Some("video/mp4"),
        "webm" => Some("video/webm"),
        "mov" => Some("video/quicktime"),
        _ => None,
    }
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
    let mime = mime_for_ext(&ext)
        .ok_or_else(|| format!("Inline preview is not supported for .{} files", ext))?;
    let bytes = fs::read(path).map_err(|e| format!("Failed reading file: {}", e))?;
    Ok(format!("data:{};base64,{}", mime, encode_base64(&bytes)))
}

// ---------------------------------------------------------------------------
// Browse .zip Archives as Virtual Folders + Safe Extraction (rf-archive style)
// ---------------------------------------------------------------------------

fn sanitize_zip_member_path(raw: &str) -> Result<PathBuf, String> {
    let normalized = raw.replace('\\', "/");
    let mut clean = PathBuf::new();
    for comp in Path::new(&normalized).components() {
        match comp {
            Component::Normal(part) => {
                let s = part.to_string_lossy();
                if s.contains(':') || s.contains('\0') {
                    return Err("Archive entry contains unsafe path characters.".to_string());
                }
                clean.push(part);
            }
            Component::CurDir => {}
            Component::ParentDir | Component::RootDir | Component::Prefix(_) => {
                return Err("Archive contains unsafe path traversal (zip-slip blocked).".to_string());
            }
        }
    }
    if clean.as_os_str().is_empty() {
        return Err("Empty archive entry path.".to_string());
    }
    Ok(clean)
}

fn non_colliding_path(target: &Path) -> PathBuf {
    if !target.exists() {
        return target.to_path_buf();
    }
    let parent = target.parent().unwrap_or_else(|| Path::new("."));
    let stem = target
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("file");
    let ext = target.extension().and_then(|e| e.to_str());
    for n in 2..1000 {
        let candidate_name = match ext {
            Some(e) => format!("{} ({}).{}", stem, n, e),
            None => format!("{} ({})", stem, n),
        };
        let candidate = parent.join(candidate_name);
        if !candidate.exists() {
            return candidate;
        }
    }
    target.to_path_buf()
}

pub fn list_zip_entries(zip_path: &str, inner_prefix: &str) -> Result<Vec<ZipEntryItem>, String> {
    let path = ensure_safe_path(zip_path)?;
    let file = File::open(&path).map_err(|e| format!("Cannot open archive: {}", e))?;
    let mut archive = ZipArchive::new(file).map_err(|e| format!("Invalid ZIP archive: {}", e))?;

    let prefix = inner_prefix
        .replace('\\', "/")
        .trim_matches('/')
        .to_string();
    let prefix_slash = if prefix.is_empty() {
        String::new()
    } else {
        format!("{}/", prefix)
    };

    let mut dirs_seen: HashSet<String> = HashSet::new();
    let mut items: Vec<ZipEntryItem> = Vec::new();

    for idx in 0..archive.len() {
        let entry = match archive.by_index(idx) {
            Ok(e) => e,
            Err(_) => continue,
        };
        let norm = entry.name().replace('\\', "/");
        let trimmed = norm.trim_start_matches('/');
        if trimmed.is_empty() {
            continue;
        }
        let rest = if prefix_slash.is_empty() {
            trimmed
        } else if let Some(r) = trimmed.strip_prefix(&prefix_slash) {
            r
        } else {
            continue;
        };
        if rest.is_empty() {
            continue;
        }

        if let Some((dir_name, _)) = rest.split_once('/') {
            if !dir_name.is_empty() && dirs_seen.insert(dir_name.to_string()) {
                let inner_path = if prefix_slash.is_empty() {
                    dir_name.to_string()
                } else {
                    format!("{}{}", prefix_slash, dir_name)
                };
                items.push(ZipEntryItem {
                    name: dir_name.to_string(),
                    inner_path,
                    is_dir: true,
                    extension: String::new(),
                    size: 0,
                    compressed_size: 0,
                });
            }
        } else if !entry.is_dir() {
            let ext = Path::new(rest)
                .extension()
                .and_then(|e| e.to_str())
                .unwrap_or("")
                .to_ascii_lowercase();
            items.push(ZipEntryItem {
                name: rest.to_string(),
                inner_path: trimmed.to_string(),
                is_dir: false,
                extension: ext,
                size: entry.size(),
                compressed_size: entry.compressed_size(),
            });
        }
    }

    items.sort_by(|a, b| {
        b.is_dir
            .cmp(&a.is_dir)
            .then_with(|| natural_cmp(&a.name, &b.name))
    });
    Ok(items)
}

pub fn read_zip_entry_text(zip_path: &str, inner_path: &str) -> Result<TextPreviewResult, String> {
    const MAX_ZIP_TEXT_PREVIEW: u64 = 512 * 1024;
    let path = ensure_safe_path(zip_path)?;
    let file = File::open(&path).map_err(|e| format!("Cannot open archive: {}", e))?;
    let mut archive = ZipArchive::new(file).map_err(|e| format!("Invalid ZIP archive: {}", e))?;
    let entry = archive
        .by_name(inner_path)
        .map_err(|e| format!("Entry not found in archive: {}", e))?;

    let total_bytes = entry.size();
    let truncated = total_bytes > MAX_ZIP_TEXT_PREVIEW;
    let mut limited = entry.take(MAX_ZIP_TEXT_PREVIEW);
    let mut buf = Vec::new();
    limited
        .read_to_end(&mut buf)
        .map_err(|e| format!("Failed reading archive entry: {}", e))?;
    let (text, enc) = decode_text_bytes(&buf);
    Ok(TextPreviewResult {
        text,
        encoding: enc.to_string(),
        truncated,
        total_bytes,
    })
}

pub fn read_zip_entry_data_url(zip_path: &str, inner_path: &str) -> Result<String, String> {
    const MAX_ZIP_MEDIA_PREVIEW: u64 = 15 * 1024 * 1024;
    let path = ensure_safe_path(zip_path)?;
    let ext = Path::new(inner_path)
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("")
        .to_ascii_lowercase();
    let mime = mime_for_ext(&ext)
        .ok_or_else(|| format!("Inline preview is not supported for .{} files inside ZIP", ext))?;

    let file = File::open(&path).map_err(|e| format!("Cannot open archive: {}", e))?;
    let mut archive = ZipArchive::new(file).map_err(|e| format!("Invalid ZIP archive: {}", e))?;
    let entry = archive
        .by_name(inner_path)
        .map_err(|e| format!("Entry not found in archive: {}", e))?;
    if entry.size() > MAX_ZIP_MEDIA_PREVIEW {
        return Err("Archive entry is larger than 15 MB; extract it first to view.".to_string());
    }
    let mut buf = Vec::new();
    entry
        .take(MAX_ZIP_MEDIA_PREVIEW + 1)
        .read_to_end(&mut buf)
        .map_err(|e| format!("Failed reading archive entry: {}", e))?;
    if buf.len() as u64 > MAX_ZIP_MEDIA_PREVIEW {
        return Err("Archive entry exceeded 15 MB safety cap.".to_string());
    }
    Ok(format!("data:{};base64,{}", mime, encode_base64(&buf)))
}

pub fn extract_zip_archive(
    zip_path: &str,
    dest_dir: Option<&str>,
    allowed_roots: &[PathBuf],
) -> Result<String, String> {
    const MAX_TOTAL_EXTRACT_BYTES: u64 = 256 * 1024 * 1024;

    let src_zip = ensure_safe_path(zip_path)?;
    let target_parent = match dest_dir {
        Some(d) if !d.trim().is_empty() => ensure_safe_path(d)?,
        _ => src_zip
            .parent()
            .ok_or_else(|| "Cannot determine destination directory.".to_string())?
            .to_path_buf(),
    };
    assert_within_allowed_roots(&target_parent, allowed_roots)?;

    let stem = src_zip
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("extracted");
    let extract_root = non_colliding_path(&target_parent.join(stem));

    let file = File::open(&src_zip).map_err(|e| format!("Cannot open archive: {}", e))?;
    let mut archive = ZipArchive::new(file).map_err(|e| format!("Invalid ZIP archive: {}", e))?;

    // Preflight every entry for zip-slip before writing anything to disk (rf-archive policy)
    for idx in 0..archive.len() {
        let entry = archive
            .by_index(idx)
            .map_err(|e| format!("Failed reading archive entry: {}", e))?;
        let raw_name = entry.name().trim_matches('/');
        if !raw_name.is_empty() {
            let _ = sanitize_zip_member_path(raw_name)?;
        }
    }

    fs::create_dir_all(&extract_root)
        .map_err(|e| format!("Failed creating extraction folder: {}", e))?;

    let mut written_total: u64 = 0;
    for idx in 0..archive.len() {
        let mut entry = archive
            .by_index(idx)
            .map_err(|e| format!("Failed reading archive entry: {}", e))?;
        let raw_name = entry.name().trim_matches('/');
        if raw_name.is_empty() {
            continue;
        }
        let rel = sanitize_zip_member_path(raw_name)?;
        let out_path = extract_root.join(&rel);
        if entry.is_dir() {
            fs::create_dir_all(&out_path).map_err(|e| e.to_string())?;
            continue;
        }
        if let Some(parent) = out_path.parent() {
            fs::create_dir_all(parent).map_err(|e| e.to_string())?;
        }
        let safe_out = non_colliding_path(&out_path);
        let mut out_file = File::create(&safe_out).map_err(|e| e.to_string())?;
        let remaining = MAX_TOTAL_EXTRACT_BYTES.saturating_sub(written_total);
        let copied = io::copy(&mut entry.by_ref().take(remaining + 1), &mut out_file)
            .map_err(|e| format!("Failed extracting entry: {}", e))?;
        written_total = written_total.saturating_add(copied);
        if written_total > MAX_TOTAL_EXTRACT_BYTES {
            let _ = fs::remove_file(&safe_out);
            return Err("Archive extraction aborted: exceeded 256 MB safety limit.".to_string());
        }
    }

    Ok(extract_root.to_string_lossy().to_string())
}

// ---------------------------------------------------------------------------
// Safe File Operations (Vault & Mounted Folders Only — Zero Silent Deletes)
// ---------------------------------------------------------------------------

pub fn create_folder_in_dir(
    parent_dir: &str,
    folder_name: &str,
    allowed_roots: &[PathBuf],
) -> Result<FsEntry, String> {
    let parent = ensure_safe_path(parent_dir)?;
    if !parent.is_dir() {
        return Err("Target directory does not exist.".to_string());
    }
    assert_within_allowed_roots(&parent, allowed_roots)?;
    let clean_name = validate_single_name(folder_name)?;
    let dest = non_colliding_path(&parent.join(&clean_name));
    fs::create_dir(&dest).map_err(|e| format!("Failed creating folder: {}", e))?;
    let meta = fs::metadata(&dest).map_err(|e| e.to_string())?;
    let final_name = dest
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or(&clean_name)
        .to_string();
    Ok(entry_from_path(&dest, final_name, &meta))
}

pub fn rename_entry_safe(
    target_path: &str,
    new_name: &str,
    allowed_roots: &[PathBuf],
) -> Result<FsEntry, String> {
    let src = ensure_safe_path(target_path)?;
    assert_within_allowed_roots(&src, allowed_roots)?;
    let clean_name = validate_single_name(new_name)?;
    let ext = Path::new(&clean_name)
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("")
        .to_ascii_lowercase();
    if is_blocked_executable_ext(&ext) {
        return Err("Renaming to executable file extensions is blocked.".to_string());
    }
    let parent = src
        .parent()
        .ok_or_else(|| "Cannot rename a root directory.".to_string())?;
    let dest = parent.join(&clean_name);
    if dest.exists() {
        return Err(format!("An item named '{}' already exists here.", clean_name));
    }
    fs::rename(&src, &dest).map_err(|e| format!("Failed renaming item: {}", e))?;
    let meta = fs::metadata(&dest).map_err(|e| e.to_string())?;
    Ok(entry_from_path(&dest, clean_name, &meta))
}

fn copy_dir_recursive(src: &Path, dest: &Path, depth: usize) -> Result<(), String> {
    if depth > 16 {
        return Err("Folder nesting limit reached during copy.".to_string());
    }
    fs::create_dir_all(dest).map_err(|e| format!("Failed creating folder: {}", e))?;
    for item in fs::read_dir(src).map_err(|e| e.to_string())?.flatten() {
        let p = item.path();
        let meta = match item.metadata() {
            Ok(m) => m,
            Err(_) => continue,
        };
        if meta.file_type().is_symlink() {
            continue;
        }
        let target = dest.join(item.file_name());
        if meta.is_dir() {
            copy_dir_recursive(&p, &target, depth + 1)?;
        } else {
            fs::copy(&p, &target).map_err(|e| format!("Failed copying file: {}", e))?;
        }
    }
    Ok(())
}

pub fn duplicate_entry_safe(
    target_path: &str,
    allowed_roots: &[PathBuf],
) -> Result<FsEntry, String> {
    let src = ensure_safe_path(target_path)?;
    assert_within_allowed_roots(&src, allowed_roots)?;
    let parent = src
        .parent()
        .ok_or_else(|| "Cannot duplicate a root directory.".to_string())?;
    let stem = src.file_stem().and_then(|s| s.to_str()).unwrap_or("copy");
    let ext = src.extension().and_then(|e| e.to_str());
    let base_copy = match ext {
        Some(e) if !src.is_dir() => format!("{} (copy).{}", stem, e),
        _ => format!("{} (copy)", stem),
    };
    let dest = non_colliding_path(&parent.join(base_copy));
    if src.is_dir() {
        copy_dir_recursive(&src, &dest, 0)?;
    } else {
        fs::copy(&src, &dest).map_err(|e| format!("Failed duplicating file: {}", e))?;
    }
    let meta = fs::metadata(&dest).map_err(|e| e.to_string())?;
    let name = dest
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("copy")
        .to_string();
    Ok(entry_from_path(&dest, name, &meta))
}

pub fn transfer_entry_safe(
    source_path: &str,
    dest_dir: &str,
    move_item: bool,
    allowed_roots: &[PathBuf],
) -> Result<FsEntry, String> {
    let src = ensure_safe_path(source_path)?;
    let dst_parent = ensure_safe_path(dest_dir)?;
    if !dst_parent.is_dir() {
        return Err("Destination folder does not exist.".to_string());
    }
    assert_within_allowed_roots(&dst_parent, allowed_roots)?;
    if move_item {
        assert_within_allowed_roots(&src, allowed_roots)?;
    }
    if src.is_dir() && dst_parent.starts_with(&src) {
        return Err("Cannot copy or move a folder into itself.".to_string());
    }

    let file_name = src
        .file_name()
        .ok_or_else(|| "Invalid source file name.".to_string())?;
    let dest = non_colliding_path(&dst_parent.join(file_name));

    if move_item {
        if fs::rename(&src, &dest).is_err() {
            // Cross-volume move fallback
            if src.is_dir() {
                copy_dir_recursive(&src, &dest, 0)?;
                fs::remove_dir_all(&src).map_err(|e| e.to_string())?;
            } else {
                fs::copy(&src, &dest).map_err(|e| format!("Failed moving file: {}", e))?;
                fs::remove_file(&src).map_err(|e| e.to_string())?;
            }
        }
    } else if src.is_dir() {
        copy_dir_recursive(&src, &dest, 0)?;
    } else {
        fs::copy(&src, &dest).map_err(|e| format!("Failed copying file: {}", e))?;
    }

    let meta = fs::metadata(&dest).map_err(|e| e.to_string())?;
    let name = dest
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("item")
        .to_string();
    Ok(entry_from_path(&dest, name, &meta))
}

// ---------------------------------------------------------------------------
// Mini Disk Usage Breakdown (rf-core/treemap.rs inspired)
// ---------------------------------------------------------------------------

pub fn scan_folder_disk_usage(dir_path: &str) -> Result<DiskUsageReport, String> {
    const MAX_FILES_SCANNED: u64 = 25_000;
    const MAX_DEPTH: usize = 8;

    let root = ensure_safe_path(dir_path)?;
    if !root.is_dir() {
        return Err("Folder does not exist.".to_string());
    }

    let mut total_bytes = 0u64;
    let mut total_files = 0u64;
    let mut total_dirs = 0u64;
    let mut truncated = false;
    let mut top_buckets: BTreeMap<String, DiskUsageItem> = BTreeMap::new();

    let direct_entries = fs::read_dir(&root).map_err(|e| e.to_string())?;
    for item in direct_entries.flatten() {
        let entry_path = item.path();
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
        if !meta.is_dir() {
            let sz = meta.len();
            total_bytes = total_bytes.saturating_add(sz);
            total_files += 1;
            top_buckets.insert(
                entry_path.to_string_lossy().to_string(),
                DiskUsageItem {
                    name,
                    path: entry_path.to_string_lossy().to_string(),
                    is_dir: false,
                    size: sz,
                    file_count: 1,
                },
            );
            continue;
        }

        total_dirs += 1;
        let mut dir_bytes = 0u64;
        let mut dir_files = 0u64;
        let mut stack: Vec<(PathBuf, usize)> = vec![(entry_path.clone(), 0)];
        while let Some((cur, depth)) = stack.pop() {
            if total_files >= MAX_FILES_SCANNED {
                truncated = true;
                break;
            }
            let rd = match fs::read_dir(&cur) {
                Ok(r) => r,
                Err(_) => continue,
            };
            for sub in rd.flatten() {
                if total_files >= MAX_FILES_SCANNED {
                    truncated = true;
                    break;
                }
                let sp = sub.path();
                let sm = match sub.metadata() {
                    Ok(m) => m,
                    Err(_) => continue,
                };
                if sm.file_type().is_symlink() {
                    continue;
                }
                if sm.is_dir() {
                    total_dirs += 1;
                    if depth < MAX_DEPTH {
                        stack.push((sp, depth + 1));
                    }
                } else {
                    let sz = sm.len();
                    dir_bytes = dir_bytes.saturating_add(sz);
                    dir_files += 1;
                    total_bytes = total_bytes.saturating_add(sz);
                    total_files += 1;
                }
            }
        }
        top_buckets.insert(
            entry_path.to_string_lossy().to_string(),
            DiskUsageItem {
                name,
                path: entry_path.to_string_lossy().to_string(),
                is_dir: true,
                size: dir_bytes,
                file_count: dir_files,
            },
        );
    }

    let mut items: Vec<DiskUsageItem> = top_buckets.into_values().collect();
    items.sort_by(|a, b| b.size.cmp(&a.size).then_with(|| natural_cmp(&a.name, &b.name)));
    items.truncate(12);

    Ok(DiskUsageReport {
        root_path: root.to_string_lossy().to_string(),
        total_bytes,
        total_files,
        total_dirs,
        truncated,
        items,
    })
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
    use std::io::Write;
    use uuid::Uuid;
    use zip::write::SimpleFileOptions;
    use zip::ZipWriter;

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

        write_text_file(
            ok_file.to_str().unwrap(),
            "updated",
            std::slice::from_ref(&allowed_dir),
            &[],
        )
        .expect("write inside allowed root");
        assert_eq!(fs::read_to_string(&ok_file).unwrap(), "updated");

        let exe_res = write_text_file(
            exe_file.to_str().unwrap(),
            "bad",
            std::slice::from_ref(&allowed_dir),
            &[],
        );
        assert!(exe_res.is_err());

        let out_res = write_text_file(
            outside_file.to_str().unwrap(),
            "hacked",
            std::slice::from_ref(&allowed_dir),
            &[],
        );
        assert!(out_res.is_err());
        assert_eq!(fs::read_to_string(&outside_file).unwrap(), "do-not-touch");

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
    fn list_directory_hides_dotfiles_and_sorts_naturally() {
        let base = std::env::temp_dir().join(format!("phour-list-test-{}", Uuid::new_v4()));
        fs::create_dir_all(base.join("zeta-folder")).expect("dir");
        fs::write(base.join(".hidden"), "x").expect("hidden");
        fs::write(base.join("chapter 10.md"), "ten").expect("c10");
        fs::write(base.join("chapter 2.md"), "two").expect("c2");

        let items = list_directory(base.to_str().unwrap()).expect("list");
        assert_eq!(items.len(), 3);
        assert!(items[0].is_dir);
        assert_eq!(items[0].name, "zeta-folder");
        assert_eq!(items[1].name, "chapter 2.md");
        assert_eq!(items[2].name, "chapter 10.md");

        let _ = fs::remove_dir_all(&base);
    }

    #[test]
    fn zip_virtual_browse_preview_and_safe_extract_guard() {
        let base = std::env::temp_dir().join(format!("phour-zip-test-{}", Uuid::new_v4()));
        fs::create_dir_all(&base).expect("base");
        let zip_path = base.join("bundle.zip");

        {
            let file = File::create(&zip_path).expect("zip file");
            let mut writer = ZipWriter::new(file);
            let opts = SimpleFileOptions::default();
            writer.start_file("docs/readme.md", opts).expect("start");
            writer.write_all(b"# Hello Zip").expect("write");
            writer.start_file("root.txt", opts).expect("start2");
            writer.write_all(b"top level").expect("write2");
            writer.finish().expect("finish");
        }

        let root_items = list_zip_entries(zip_path.to_str().unwrap(), "").expect("list root");
        assert_eq!(root_items.len(), 2);
        assert!(root_items[0].is_dir);
        assert_eq!(root_items[0].name, "docs");
        assert_eq!(root_items[1].name, "root.txt");

        let nested = list_zip_entries(zip_path.to_str().unwrap(), "docs").expect("list docs");
        assert_eq!(nested.len(), 1);
        assert_eq!(nested[0].name, "readme.md");

        let preview =
            read_zip_entry_text(zip_path.to_str().unwrap(), "docs/readme.md").expect("preview");
        assert_eq!(preview.text, "# Hello Zip");

        let extracted_dir = extract_zip_archive(
            zip_path.to_str().unwrap(),
            None,
            std::slice::from_ref(&base),
        )
        .expect("extract");
        assert!(Path::new(&extracted_dir).join("docs").join("readme.md").is_file());

        // Zip-slip guard check
        assert!(sanitize_zip_member_path("../evil.txt").is_err());
        assert!(sanitize_zip_member_path("/abs/evil.txt").is_err());

        let _ = fs::remove_dir_all(&base);
    }

    #[test]
    fn recursive_search_supports_ext_kind_and_skips_node_modules() {
        let base = std::env::temp_dir().join(format!("phour-search-test-{}", Uuid::new_v4()));
        fs::create_dir_all(base.join("docs")).expect("docs");
        fs::create_dir_all(base.join("node_modules/pkg")).expect("nm");
        fs::write(base.join("docs/report-2026.pdf"), "pdf").expect("pdf");
        fs::write(base.join("docs/notes.md"), "md").expect("md");
        fs::write(base.join("node_modules/pkg/report-ignored.pdf"), "ignored").expect("nm pdf");

        let found = search_directory_recursive(base.to_str().unwrap(), "report ext:pdf", None)
            .expect("search");
        assert_eq!(found.len(), 1);
        assert_eq!(found[0].name, "report-2026.pdf");

        let excluded =
            search_directory_recursive(base.to_str().unwrap(), "-ext:pdf kind:doc", None)
                .expect("exclude");
        assert_eq!(excluded.len(), 1);
        assert_eq!(excluded[0].name, "notes.md");

        let _ = fs::remove_dir_all(&base);
    }

    #[test]
    fn safe_file_ops_and_disk_usage_work_inside_allowed_roots() {
        let base = std::env::temp_dir().join(format!("phour-ops-test-{}", Uuid::new_v4()));
        let dir_a = base.join("a");
        let dir_b = base.join("b");
        fs::create_dir_all(&dir_a).expect("a");
        fs::create_dir_all(&dir_b).expect("b");

        let folder = create_folder_in_dir(
            dir_a.to_str().unwrap(),
            "Sprint",
            std::slice::from_ref(&base),
        )
        .expect("create folder");
        assert!(Path::new(&folder.path).is_dir());

        let file_a = dir_a.join("spec.md");
        fs::write(&file_a, "1234567890").expect("seed");
        let dup = duplicate_entry_safe(file_a.to_str().unwrap(), std::slice::from_ref(&base))
            .expect("dup");
        assert!(dup.name.contains("copy"));

        let renamed = rename_entry_safe(
            &dup.path,
            "spec-v2.md",
            std::slice::from_ref(&base),
        )
        .expect("rename");
        assert_eq!(renamed.name, "spec-v2.md");

        let copied = transfer_entry_safe(
            &renamed.path,
            dir_b.to_str().unwrap(),
            false,
            std::slice::from_ref(&base),
        )
        .expect("copy");
        assert!(Path::new(&copied.path).is_file());

        let usage = scan_folder_disk_usage(base.to_str().unwrap()).expect("usage");
        assert_eq!(usage.total_bytes, 30);
        assert_eq!(usage.total_files, 3);

        let _ = fs::remove_dir_all(&base);
    }

    #[test]
    fn smart_text_preview_decodes_utf16_bom() {
        let base = std::env::temp_dir().join(format!("phour-txt-test-{}", Uuid::new_v4()));
        fs::create_dir_all(&base).expect("base");
        let f = base.join("utf16.txt");
        let mut bytes = vec![0xFF, 0xFE];
        for ch in "Hello Phour".encode_utf16() {
            bytes.extend_from_slice(&ch.to_le_bytes());
        }
        fs::write(&f, &bytes).expect("write");

        let res = read_text_file_smart(f.to_str().unwrap()).expect("read");
        assert_eq!(res.text, "Hello Phour");
        assert_eq!(res.encoding, "UTF-16 LE");
        assert!(!res.truncated);

        let _ = fs::remove_dir_all(&base);
    }
}
