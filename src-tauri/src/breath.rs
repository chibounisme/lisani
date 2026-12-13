#[cfg(feature = "smoke")]
pub mod smoke;

use crate::{secondary, studio, tray};
use serde::{Deserialize, Serialize};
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
                .incognito(cfg!(feature = "smoke"))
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

#[derive(Clone, Copy, Deserialize, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Action {
    Done,
    Free,
    Call,
    Pacing,
}

#[tauri::command]
pub fn finish_breath(window: WebviewWindow, action: Action) -> Result<(), &'static str> {
    if window.label() != LABEL {
        return Err("Open Quick breath from the tray.");
    }
    let app = window.app_handle();
    if !matches!(action, Action::Done) {
        tray::reveal(app);
        if !studio::lock(&app.state::<studio::SharedStudio>())?.in_practice {
            app.emit_to("main", "menu-command", action)
                .map_err(|_| "Couldn’t open practice.")?;
        }
    }
    window.close().map_err(|_| "Couldn’t close Quick breath.")
}

#[cfg(test)]
mod tests {
    use super::Action;

    #[test]
    fn the_break_can_only_finish_or_request_an_exercise() {
        for action in ["done", "free", "call", "pacing"] {
            let value = serde_json::json!(action);
            let allowed = serde_json::from_value::<Action>(value.clone()).unwrap();
            assert_eq!(serde_json::to_value(allowed).unwrap(), value);
        }
        for command in ["dictate", "quit", "start_recording", "settings", ""] {
            assert!(serde_json::from_value::<Action>(serde_json::json!(command)).is_err());
        }
    }
}
