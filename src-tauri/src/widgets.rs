use crate::models::StickyWindowState;
use serde::{Deserialize, Serialize};
use tauri::{
    window::Color, AppHandle, Emitter, LogicalPosition, LogicalSize, Manager, Size, WebviewUrl,
    WebviewWindow, WebviewWindowBuilder,
};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StickyRect {
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
}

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
        Some(s) => (
            s.x,
            s.y,
            s.width.max(260.0),
            s.height.max(220.0),
            s.always_on_top,
        ),
        None => (160.0, 140.0, 320.0, 360.0, true),
    };

    let note_id_json = serde_json::to_string(note_id).unwrap_or_else(|_| "\"\"".to_string());
    let init_script = format!(
        "window.__PHOUR_SURFACE__ = {{ surface: \"sticky\", noteId: {} }};",
        note_id_json
    );

    WebviewWindowBuilder::new(app, &label, WebviewUrl::App("index.html".into()))
        .title("Phour Sticky")
        .inner_size(w, h)
        // Small floor so the sticky can collapse into a 38px roll-up bar,
        // a 36x148 edge-tuck tab, or a 192x38 corner pill cleanly on Windows.
        .min_inner_size(34.0, 36.0)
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

/// Apply a native spatial layout mode to a floating Sticky Note window:
/// - `normal`: restores full editable dimensions, clamped inside the monitor work area
/// - `shaded`: collapses vertically to a sleek 38px title bar (roll-up)
/// - `dock-left` / `dock-right`: tucks flush against the monitor edge as a 36x148 pull-tab
/// - `peek-left` / `peek-right`: slides out from the docked edge for quick hover-peek
/// - `corner-tl` / `corner-tr` / `corner-bl` / `corner-br`: shrinks to a 192x38 pill tucked cleanly in a corner (above taskbar)
/// - `expand-tl` / `expand-tr` / `expand-bl` / `expand-br`: expands back out anchored to that same corner
/// - `hide`: hides the sticky without closing it (bring back via Ctrl+Alt+H or System Tray)
pub fn apply_sticky_layout(
    win: &WebviewWindow,
    mode: &str,
    restore: Option<StickyRect>,
) -> Result<StickyRect, String> {
    if mode == "hide" {
        let _ = win.hide();
        return Ok(restore.unwrap_or(StickyRect {
            x: 160.0,
            y: 140.0,
            width: 320.0,
            height: 360.0,
        }));
    }

    let monitor = win
        .current_monitor()
        .ok()
        .flatten()
        .or_else(|| win.primary_monitor().ok().flatten());

    let scale = monitor
        .as_ref()
        .map(|m| m.scale_factor())
        .filter(|s| *s > 0.0)
        .unwrap_or(1.0);

    let (wx, wy, ww, wh) = match monitor {
        Some(m) => {
            let wa = m.work_area();
            (
                wa.position.x as f64 / scale,
                wa.position.y as f64 / scale,
                (wa.size.width as f64 / scale).max(640.0),
                (wa.size.height as f64 / scale).max(480.0),
            )
        }
        None => (0.0, 0.0, 1440.0, 860.0),
    };

    let cur_pos = win
        .outer_position()
        .map(|p| (p.x as f64 / scale, p.y as f64 / scale))
        .unwrap_or((160.0, 140.0));
    let cur_size = win
        .inner_size()
        .map(|s| (s.width as f64 / scale, s.height as f64 / scale))
        .unwrap_or((320.0, 360.0));

    let base = restore.unwrap_or(StickyRect {
        x: cur_pos.0,
        y: cur_pos.1,
        width: cur_size.0.max(300.0),
        height: cur_size.1.max(320.0),
    });
    let (tx, ty, tw, th, resizable, force_top) =
        compute_sticky_layout_geometry(mode, (wx, wy, ww, wh), cur_pos, cur_size, base);

    let _ = win.set_min_size(Some(Size::Logical(LogicalSize::new(34.0, 36.0))));
    let _ = win.set_resizable(resizable);
    if force_top {
        let _ = win.set_always_on_top(true);
    }
    win.set_size(Size::Logical(LogicalSize::new(tw, th)))
        .map_err(|e| format!("Failed resizing sticky window: {}", e))?;
    win.set_position(tauri::Position::Logical(LogicalPosition::new(tx, ty)))
        .map_err(|e| format!("Failed positioning sticky window: {}", e))?;

    Ok(StickyRect {
        x: tx,
        y: ty,
        width: tw,
        height: th,
    })
}

pub fn compute_sticky_layout_geometry(
    mode: &str,
    work_area: (f64, f64, f64, f64),
    cur_pos: (f64, f64),
    cur_size: (f64, f64),
    base: StickyRect,
) -> (f64, f64, f64, f64, bool, bool) {
    let (wx, wy, ww, wh) = work_area;
    let rw = base.width.clamp(260.0, (ww - 24.0).max(260.0));
    let rh = base.height.clamp(220.0, (wh - 24.0).max(220.0));

    let margin = 12.0;
    let tab_w = 36.0;
    let tab_h = 152.0;
    let pill_w = 196.0;
    let pill_h = 38.0;
    let shade_h = 38.0;

    match mode {
        "shaded" => {
            let sw = cur_size.0.max(240.0).min(ww - 24.0);
            let sx = cur_pos.0.clamp(wx + 4.0, (wx + ww - sw - 4.0).max(wx));
            let sy = cur_pos.1.clamp(wy + 4.0, (wy + wh - shade_h - 4.0).max(wy));
            (sx, sy, sw, shade_h, false, false)
        }
        "dock-left" => {
            let dy = cur_pos.1.clamp(wy + 20.0, (wy + wh - tab_h - 20.0).max(wy));
            (wx, dy, tab_w, tab_h, false, true)
        }
        "dock-right" => {
            let dy = cur_pos.1.clamp(wy + 20.0, (wy + wh - tab_h - 20.0).max(wy));
            (wx + ww - tab_w, dy, tab_w, tab_h, false, true)
        }
        "peek-left" => {
            let py = cur_pos.1.clamp(wy + margin, (wy + wh - rh - margin).max(wy));
            (wx + 6.0, py, rw, rh, true, true)
        }
        "peek-right" => {
            let py = cur_pos.1.clamp(wy + margin, (wy + wh - rh - margin).max(wy));
            (wx + ww - rw - 6.0, py, rw, rh, true, true)
        }
        "corner-tl" => (wx + margin, wy + margin, pill_w, pill_h, false, true),
        "corner-tr" => (wx + ww - pill_w - margin, wy + margin, pill_w, pill_h, false, true),
        "corner-bl" => (wx + margin, wy + wh - pill_h - margin, pill_w, pill_h, false, true),
        "corner-br" => (
            wx + ww - pill_w - margin,
            wy + wh - pill_h - margin,
            pill_w,
            pill_h,
            false,
            true,
        ),
        "expand-tl" => (wx + margin, wy + margin, rw, rh, true, false),
        "expand-tr" => (wx + ww - rw - margin, wy + margin, rw, rh, true, false),
        "expand-bl" => (wx + margin, wy + wh - rh - margin, rw, rh, true, false),
        "expand-br" => (
            wx + ww - rw - margin,
            wy + wh - rh - margin,
            rw,
            rh,
            true,
            false,
        ),
        _ => {
            let nx = base.x.clamp(wx + 4.0, (wx + ww - rw - 4.0).max(wx));
            let ny = base.y.clamp(wy + 4.0, (wy + wh - rh - 4.0).max(wy));
            (nx, ny, rw, rh, true, false)
        }
    }
}

/// Toggle visibility of all open floating sticky windows (`Ctrl+Alt+H` & Tray).
/// Returns `true` if stickies are now visible, `false` if hidden.
pub fn toggle_all_stickies(app: &AppHandle) -> bool {
    let stickies: Vec<WebviewWindow> = app
        .webview_windows()
        .into_iter()
        .filter(|(label, _)| label.starts_with("sticky-"))
        .map(|(_, win)| win)
        .collect();

    if stickies.is_empty() {
        return false;
    }

    let any_visible = stickies
        .iter()
        .any(|w| w.is_visible().unwrap_or(false));

    if any_visible {
        for win in stickies {
            let _ = win.hide();
        }
        false
    } else {
        for win in stickies {
            let _ = win.show();
            let _ = win.unminimize();
        }
        true
    }
}

pub fn focus_note_in_main_window(app: &AppHandle, note_id: &str) {
    if let Some(main) = app.get_webview_window("main") {
        let _ = main.show();
        let _ = main.unminimize();
        let _ = main.set_focus();
    }
    let _ = app.emit("phour://focus-note", note_id.to_string());
}

pub fn launch_focus_in_main_window(app: &AppHandle, minutes: i64) {
    if let Some(main) = app.get_webview_window("main") {
        let _ = main.show();
        let _ = main.unminimize();
        let _ = main.set_focus();
    }
    let _ = app.emit("phour://launch-focus", minutes);
}

pub fn navigate_in_main_window(app: &AppHandle, section: &str) {
    if let Some(main) = app.get_webview_window("main") {
        let _ = main.show();
        let _ = main.unminimize();
        let _ = main.set_focus();
    }
    let _ = app.emit("phour://navigate", section.to_string());
}

fn compute_capture_position(app: &AppHandle, width: f64, height: f64) -> (f64, f64) {
    let monitor = app
        .get_webview_window("main")
        .and_then(|m| m.current_monitor().ok().flatten())
        .or_else(|| app.primary_monitor().ok().flatten());
    if let Some(m) = monitor {
        let scale = m.scale_factor().max(1.0);
        let wa = m.work_area();
        let wx = wa.position.x as f64 / scale;
        let wy = wa.position.y as f64 / scale;
        let ww = (wa.size.width as f64 / scale).max(640.0);
        let wh = (wa.size.height as f64 / scale).max(480.0);
        let x = wx + ((ww - width) / 2.0).max(12.0);
        let y = wy + ((wh - height) * 0.24).max(48.0);
        return (x, y);
    }
    (410.0, 140.0)
}

/// Raycast-style global floating Quick Capture launcher (`Alt+Space` / `Ctrl+Shift+Space`).
pub fn toggle_quick_capture_window(app: &AppHandle) -> Result<bool, String> {
    const LABEL: &str = "widget-capture";
    const WIDTH: f64 = 620.0;
    const HEIGHT: f64 = 450.0;

    if let Some(win) = app.get_webview_window(LABEL) {
        let visible = win.is_visible().unwrap_or(false);
        if visible {
            let _ = win.hide();
            return Ok(false);
        } else {
            let (x, y) = compute_capture_position(app, WIDTH, HEIGHT);
            let _ = win.set_position(tauri::Position::Logical(LogicalPosition::new(x, y)));
            let _ = win.show();
            let _ = win.unminimize();
            let _ = win.set_always_on_top(true);
            let _ = win.set_focus();
            let _ = app.emit("phour://capture-opened", true);
            return Ok(true);
        }
    }

    let (x, y) = compute_capture_position(app, WIDTH, HEIGHT);
    let init_script = "window.__PHOUR_SURFACE__ = { surface: \"quick-capture\" };";

    WebviewWindowBuilder::new(app, LABEL, WebviewUrl::App("index.html".into()))
        .title("Phour Quick Capture")
        .inner_size(WIDTH, HEIGHT)
        .min_inner_size(WIDTH, 320.0)
        .position(x, y)
        .background_color(Color(11, 16, 24, 255))
        .initialization_script(init_script)
        .decorations(false)
        .shadow(true)
        .always_on_top(true)
        .focused(true)
        .visible(true)
        .skip_taskbar(true)
        .resizable(false)
        .build()
        .map_err(|e| format!("Failed opening Quick Capture window: {}", e))?;

    Ok(true)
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
        if (label.starts_with("sticky-") || label.starts_with("widget-")) && win.destroy().is_ok() {
            closed += 1;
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

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sticky_layout_edge_dock_and_corners_stay_inside_work_area() {
        let wa = (0.0, 0.0, 1920.0, 1040.0); // 1080p minus 40px taskbar
        let base = StickyRect {
            x: 200.0,
            y: 180.0,
            width: 320.0,
            height: 360.0,
        };

        let (lx, ly, lw, lh, l_res, l_top) =
            compute_sticky_layout_geometry("dock-left", wa, (200.0, 180.0), (320.0, 360.0), base.clone());
        assert_eq!((lx, ly, lw, lh, l_res, l_top), (0.0, 180.0, 36.0, 152.0, false, true));

        let (rx, _, rw, rh, _, _) =
            compute_sticky_layout_geometry("dock-right", wa, (200.0, 180.0), (320.0, 360.0), base.clone());
        assert_eq!((rx, rw, rh), (1920.0 - 36.0, 36.0, 152.0));

        let (cx, cy, cw, ch, _, _) =
            compute_sticky_layout_geometry("corner-br", wa, (200.0, 180.0), (320.0, 360.0), base.clone());
        assert_eq!((cx, cy, cw, ch), (1920.0 - 196.0 - 12.0, 1040.0 - 38.0 - 12.0, 196.0, 38.0));

        let (sx, sy, sw, sh, s_res, _) =
            compute_sticky_layout_geometry("shaded", wa, (200.0, 180.0), (320.0, 360.0), base.clone());
        assert_eq!((sx, sy, sw, sh, s_res), (200.0, 180.0, 320.0, 38.0, false));

        // Normal mode clamps offscreen coordinates cleanly back inside work area
        let offscreen = StickyRect {
            x: 5000.0,
            y: 4000.0,
            width: 320.0,
            height: 360.0,
        };
        let (nx, ny, nw, nh, n_res, _) =
            compute_sticky_layout_geometry("normal", wa, (5000.0, 4000.0), (320.0, 360.0), offscreen);
        assert!(nx + nw <= 1920.0);
        assert!(ny + nh <= 1040.0);
        assert!(n_res);
    }
}
