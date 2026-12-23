use crate::widgets;
use notify::{recommended_watcher, Event, EventKind, RecommendedWatcher, RecursiveMode, Watcher};
use std::path::Path;
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use tauri::AppHandle;

pub struct VaultWatcher {
    inner: Mutex<Option<RecommendedWatcher>>,
}

impl Default for VaultWatcher {
    fn default() -> Self {
        Self {
            inner: Mutex::new(None),
        }
    }
}

impl VaultWatcher {
    pub fn watch_vault(&self, app: AppHandle, vault_path: &Path) -> Result<(), String> {
        let last_emit = Arc::new(Mutex::new(None::<Instant>));
        let throttle = Duration::from_millis(300);

        let mut watcher = recommended_watcher(move |res: notify::Result<Event>| {
            let Ok(event) = res else { return };
            let relevant_kind = matches!(
                event.kind,
                EventKind::Create(_) | EventKind::Modify(_) | EventKind::Remove(_)
            );
            if !relevant_kind {
                return;
            }
            let touches_note = event.paths.iter().any(|p| {
                p.extension()
                    .and_then(|e| e.to_str())
                    .map(|ext| matches!(ext.to_ascii_lowercase().as_str(), "md" | "txt"))
                    .unwrap_or(false)
            });
            if !touches_note {
                return;
            }

            let mut should_emit = false;
            if let Ok(mut guard) = last_emit.lock() {
                let elapsed_ok = match *guard {
                    Some(prev) => prev.elapsed() >= throttle,
                    None => true,
                };
                if elapsed_ok {
                    *guard = Some(Instant::now());
                    should_emit = true;
                }
            }
            if should_emit {
                widgets::broadcast_data_change(&app, "notes");
            }
        })
        .map_err(|e| format!("Failed creating vault file watcher: {}", e))?;

        for subdir in ["notes", "stickies"] {
            let target = vault_path.join(subdir);
            let _ = std::fs::create_dir_all(&target);
            if target.exists() {
                let _ = watcher.watch(&target, RecursiveMode::NonRecursive);
            }
        }

        if let Ok(mut guard) = self.inner.lock() {
            *guard = Some(watcher);
        }
        Ok(())
    }
}
