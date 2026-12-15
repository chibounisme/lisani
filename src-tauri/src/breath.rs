#[cfg(feature = "smoke")]
pub mod smoke;

use crate::{secondary, studio, tray};
use std::sync::Mutex;
use tauri::{AppHandle, Emitter, Manager, WebviewWindow};

pub const LABEL: &str = "breath";

pub fn dismiss<R: tauri::Runtime>(app: &AppHandle<R>) {
    if let Some(panel) = app.get_webview_window(LABEL) {
        let _ = panel.destroy();
    }
}

fn capturing(app: &AppHandle) -> bool {
    app.state::<studio::SharedStudio>()
        .lock()
        .is_ok_and(|studio| studio.capturing())
}

fn show(app: &AppHandle) -> tauri::Result<()> {
    if capturing(app) {
        tray::reveal(app);
        return Ok(());
    }
    let panel = match app.get_webview_window(LABEL) {
        Some(panel) => panel,
        None => secondary::build(app, LABEL, |builder| {
            builder
                .title("Quick breath · Lisani")
                .inner_size(580.0, 560.0)
                .min_inner_size(360.0, 420.0)
                .center()
        })?,
    };
    if app.get_webview_window("main").is_none() || capturing(app) {
        panel.destroy()?;
        tray::reveal(app);
        return Ok(());
    }
    panel.unminimize()?;
    panel.show()?;
    panel.set_focus()
}

pub fn open(app: &AppHandle) {
    let app = app.clone();
    // WebView2 creation must run outside the menu event on Windows.
    tauri::async_runtime::spawn_blocking(move || {
        static OPENING: Mutex<()> = Mutex::new(());
        let Ok(_guard) = OPENING.try_lock() else {
            return;
        };
        if show(&app).is_err() {
            dismiss(&app);
            tray::reveal(&app);
            let _ = app.emit_to("main", "menu-command", "breath");
        }
    });
}

#[tauri::command]
pub fn finish_breath(window: WebviewWindow) -> Result<(), &'static str> {
    if window.label() != LABEL {
        return Err("Open Quick breath from the tray.");
    }
    window.close().map_err(|_| "Couldn’t close Quick breath.")
}
