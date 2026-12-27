use crate::{language::Language, menu, onboarding, studio};
use tauri::{
    AppHandle, Emitter, Manager, Runtime,
    menu::{Menu, MenuEvent, MenuItem, PredefinedMenuItem},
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

pub fn menu<R: Runtime>(app: &AppHandle<R>, language: Language) -> tauri::Result<Menu<R>> {
    let ready = onboarding::onboarding_complete(app.clone());
    let menu = &language.labels().menu;
    let item = |id: &str, label: &str| {
        let enabled = ready || matches!(id, "tray-open" | "tray-quit");
        MenuItem::with_id(app, id, label, enabled, None::<&str>)
    };
    Menu::with_items(
        app,
        &[
            &item("tray-open", &menu.open)?,
            &item("tray-rehearsal", &menu.new_practice)?,
            &PredefinedMenuItem::separator(app)?,
            &item("tray-breath", &menu.breathing)?,
            &PredefinedMenuItem::separator(app)?,
            &item("tray-settings", &menu.settings)?,
            &item("tray-quit", &menu.quit)?,
        ],
    )
}

pub fn handle(app: &AppHandle, event: MenuEvent) {
    let Some(action) = event.id().as_ref().strip_prefix("tray-") else {
        return;
    };
    if action == "quit" && !menu::confirm_quit(app) {
        app.exit(0);
        return;
    }
    reveal(app);
    if matches!(action, "open" | "quit") {
        return;
    }
    // A queued click can arrive after a recording has started.
    if action == "breath"
        && (!onboarding::onboarding_complete(app.clone())
            || !studio::lock(&app.state::<studio::SharedStudio>())
                .is_ok_and(|s| !s.capturing() && !s.in_practice && !s.installing))
    {
        return;
    }
    let _ = app.emit_to("main", "menu-command", action);
}

pub fn install(app: &AppHandle) -> tauri::Result<()> {
    let language = Language::current(app);
    let menu = menu(app, language)?;
    TrayIconBuilder::with_id("lisani")
        .icon_templated(icon::status())
        .tooltip(&language.labels().app_name)
        .menu(&menu)
        .show_menu_on_left_click(true)
        .on_menu_event(handle)
        .build(app)?;
    Ok(())
}
