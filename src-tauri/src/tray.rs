use crate::{breath, menu};
use tauri::{
    AppHandle, Emitter, Manager,
    menu::{Menu, MenuItem, PredefinedMenuItem},
    tray::TrayIconBuilder,
};

mod icon;

pub fn reveal(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
    }
}

pub fn install(app: &AppHandle) -> tauri::Result<()> {
    let item = |id: &str, text: &str| MenuItem::with_id(app, id, text, true, None::<&str>);
    let menu = Menu::with_items(
        app,
        &[
            &item("tray-open", "Open Lisani")?,
            &item("tray-rehearsal", "New Rehearsal…")?,
            &PredefinedMenuItem::separator(app)?,
            &item("tray-breath", "Quick Breath")?,
            &item("tray-call", "AI Practice Call")?,
            &PredefinedMenuItem::separator(app)?,
            &item("tray-settings", "Settings…")?,
            &item("tray-quit", "Quit Lisani")?,
        ],
    )?;
    TrayIconBuilder::with_id("lisani")
        .icon_templated(icon::status())
        .tooltip("Lisani")
        .menu(&menu)
        .show_menu_on_left_click(true)
        .on_menu_event(|app, event| {
            let Some(action) = event.id().as_ref().strip_prefix("tray-") else {
                return;
            };
            match action {
                "breath" => breath::open(app),
                "quit" => {
                    if menu::confirm_quit(app) {
                        reveal(app);
                    } else {
                        app.exit(0);
                    }
                }
                _ => {
                    reveal(app);
                    if action != "open" {
                        let _ = app.emit_to("main", "menu-command", action);
                    }
                }
            }
        })
        .build(app)?;
    Ok(())
}
