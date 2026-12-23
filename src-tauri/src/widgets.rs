use crate::models::StickyWindowState;
use tauri::{window::Color, AppHandle, Emitter, Manager, WebviewUrl, WebviewWindowBuilder};

pub fn broadcast_data_change(app: &AppHandle, domain: &str) {
    let _ = app.emit("phour://data-changed", domain);
}

pub fn open_sticky_window(
    app: &AppHandle,
    note_id: &str,
    saved: Option<StickyWindowState>,
) -> Result<(), String> {
    let label = format!("sticky-{}", sanitize_label(note_id));

    if let Some(win) = app.get_webview_window(&label) {
        let _ = win.show();
        let _ = win.unminimize();
        let _ = win.set_focus();
        return Ok(());
    }

    let (x, y, w, h, on_top) = match saved {
        Some(s) => (s.x, s.y, s.width.max(240.0), s.height.max(220.0), s.always_on_top),
        None => (160.0, 140.0, 310.0, 340.0, true),
    };

    let note_id_json = serde_json::to_string(note_id).unwrap_or_else(|_| "\"\"".to_string());
    let init_script = format!(
        "window.__PHOUR_SURFACE__ = {{ surface: \"sticky\", noteId: {} }};",
        note_id_json
    );

    WebviewWindowBuilder::new(app, &label, WebviewUrl::App("index.html".into()))
        .title("Phour Sticky")
        .inner_size(w, h)
        .min_inner_size(240.0, 210.0)
        .position(x, y)
        .background_color(Color(11, 16, 24, 255))
        .initialization_script(&init_script)
        .decorations(false)
        .shadow(true)
        .always_on_top(on_top)
        .focused(true)
        .visible(true)
        .skip_taskbar(true)
        .resizable(true)
        .build()
        .map_err(|e| format!("Failed opening sticky note window: {}", e))?;

    Ok(())
}

pub fn toggle_desktop_widget(app: &AppHandle, kind: &str) -> Result<bool, String> {
    let (label, title, surface, width, height, pos_x, pos_y) = match kind {
        "todo" => (
            "widget-todo",
            "Phour — Today",
            "widget-todo",
            340.0,
            420.0,
            920.0,
            84.0,
        ),
        "habits" => (
            "widget-habits",
            "Phour — Habits",
            "widget-habits",
            340.0,
            350.0,
            920.0,
            524.0,
        ),
        "focus" => (
            "widget-focus",
            "Phour — Focus",
            "widget-focus",
            270.0,
            210.0,
            960.0,
            84.0,
        ),
        _ => return Err(format!("Unknown widget type: {}", kind)),
    };

    if let Some(win) = app.get_webview_window(label) {
        let visible = win.is_visible().unwrap_or(false);
        if visible {
            let _ = win.hide();
            return Ok(false);
        } else {
            let _ = win.show();
            let _ = win.unminimize();
            let _ = win.set_always_on_top(true);
            let _ = win.set_focus();
            return Ok(true);
        }
    }

    let init_script = format!(
        "window.__PHOUR_SURFACE__ = {{ surface: \"{}\" }};",
        surface
    );

    WebviewWindowBuilder::new(app, label, WebviewUrl::App("index.html".into()))
        .title(title)
        .inner_size(width, height)
        .min_inner_size(if kind == "focus" { 240.0 } else { 280.0 }, if kind == "focus" { 180.0 } else { 260.0 })
        .position(pos_x, pos_y)
        .background_color(Color(11, 16, 24, 255))
        .initialization_script(&init_script)
        .decorations(false)
        .shadow(true)
        .always_on_top(true)
        .focused(true)
        .visible(true)
        .skip_taskbar(true)
        .resizable(true)
        .build()
        .map_err(|e| format!("Failed opening widget window: {}", e))?;

    Ok(true)
}

pub fn close_all_floating_windows(app: &AppHandle) -> usize {
    let mut closed = 0usize;
    for (label, win) in app.webview_windows() {
        if label.starts_with("sticky-") || label.starts_with("widget-") {
            if win.destroy().is_ok() {
                closed += 1;
            }
        }
    }
    closed
}

pub fn set_window_always_on_top(app: &AppHandle, label: &str, on_top: bool) -> Result<(), String> {
    if let Some(win) = app.get_webview_window(label) {
        win.set_always_on_top(on_top)
            .map_err(|e| format!("Failed updating pin mode: {}", e))?;
        Ok(())
    } else {
        Err("Window not found".to_string())
    }
}

fn sanitize_label(raw: &str) -> String {
    raw.chars()
        .filter(|c| c.is_ascii_alphanumeric() || *c == '-' || *c == '_')
        .collect()
}
