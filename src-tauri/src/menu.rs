use crate::language::Language;
use std::sync::atomic::{AtomicBool, Ordering};
use tauri::{
    AppHandle, Emitter, Manager, Runtime,
    menu::{
        HELP_SUBMENU_ID, Menu, MenuEvent, MenuItem, PredefinedMenuItem as System, Submenu,
        WINDOW_SUBMENU_ID,
    },
};

pub fn build<R: Runtime>(app: &AppHandle<R>, language: Language) -> tauri::Result<Menu<R>> {
    let ready = crate::onboarding::onboarding_complete(app.clone());
    let labels = language.labels();
    let menu = &labels.menu;
    // Retain each platform's default predefined titles and mnemonics in English.
    let native = |label: &'static str| (language == Language::Ar).then_some(label);
    let shortcut =
        |id: &str, text: &str, keys: &str| MenuItem::with_id(app, id, text, ready, Some(keys));
    let about = MenuItem::with_id(app, "about", &menu.about, ready, None::<&str>)?;
    let settings = shortcut(
        "settings",
        &menu.settings,
        if cfg!(target_os = "macos") {
            "Cmd+,"
        } else {
            "Ctrl+,"
        },
    )?;

    // Keep Tauri's reserved menu IDs for native Window and Help integration.
    Menu::with_items(
        app,
        &[
            #[cfg(target_os = "macos")]
            &Submenu::with_items(
                app,
                &labels.app_name,
                true,
                &[
                    &about,
                    &System::separator(app)?,
                    &settings,
                    &System::separator(app)?,
                    &System::services(app, native(&menu.services))?,
                    &System::separator(app)?,
                    &System::hide(app, native(&menu.hide))?,
                    &System::hide_others(app, native(&menu.hide_others))?,
                    &System::separator(app)?,
                    &System::quit(app, native(&menu.quit))?,
                ],
            )?,
            &Submenu::with_items(
                app,
                &menu.file,
                true,
                &[
                    &shortcut("rehearsal", &menu.new_practice, "CmdOrCtrl+N")?,
                    &System::separator(app)?,
                    #[cfg(not(target_os = "macos"))]
                    &settings,
                    #[cfg(not(target_os = "linux"))]
                    &System::close_window(app, native(&menu.close_window))?,
                    #[cfg(windows)]
                    &System::quit(app, native(&menu.quit))?,
                ],
            )?,
            &Submenu::with_items(
                app,
                &menu.edit,
                true,
                &[
                    &System::undo(app, native(&menu.undo))?,
                    &System::redo(app, native(&menu.redo))?,
                    &System::separator(app)?,
                    &System::cut(app, native(&menu.cut))?,
                    &System::copy(app, native(&menu.copy))?,
                    &System::paste(app, native(&menu.paste))?,
                    &System::select_all(app, native(&menu.select_all))?,
                ],
            )?,
            &Submenu::with_items(
                app,
                &menu.view,
                true,
                &[
                    &shortcut(
                        "sidebar",
                        &menu.toggle_sidebar,
                        if cfg!(target_os = "macos") {
                            "Cmd+Ctrl+S"
                        } else {
                            "Ctrl+Shift+S"
                        },
                    )?,
                    &System::separator(app)?,
                    &shortcut("today", &menu.practice, "CmdOrCtrl+1")?,
                    &shortcut("breath", &menu.breathing, "CmdOrCtrl+2")?,
                    &shortcut("progress", &menu.history, "CmdOrCtrl+3")?,
                    &shortcut("stats", &menu.stats, "CmdOrCtrl+5")?,
                    &shortcut("usage", &menu.usage, "CmdOrCtrl+4")?,
                    #[cfg(target_os = "macos")]
                    &System::separator(app)?,
                    #[cfg(target_os = "macos")]
                    &System::fullscreen(app, native(&menu.fullscreen))?,
                ],
            )?,
            &Submenu::with_id_and_items(
                app,
                WINDOW_SUBMENU_ID,
                &menu.window,
                true,
                &[
                    &System::minimize(app, native(&menu.minimize))?,
                    &System::maximize(app, native(&menu.maximize))?,
                    #[cfg(target_os = "macos")]
                    &System::separator(app)?,
                    &System::close_window(app, native(&menu.close_window))?,
                ],
            )?,
            &Submenu::with_id_and_items(
                app,
                HELP_SUBMENU_ID,
                &menu.help,
                true,
                &[
                    #[cfg(not(target_os = "macos"))]
                    &about,
                    &shortcut("shortcuts", &menu.shortcuts, "CmdOrCtrl+/")?,
                ],
            )?,
        ],
    )
}

const DESTINATIONS: &[&str] = &[
    "about",
    "settings",
    "rehearsal",
    "sidebar",
    "today",
    "breath",
    "progress",
    "stats",
    "usage",
    "shortcuts",
];

pub fn handle(app: &AppHandle, event: MenuEvent) {
    let id = event.id().as_ref();
    if DESTINATIONS.contains(&id) {
        let _ = app.emit_to("main", "menu-command", id);
    }
}

#[cfg(feature = "smoke")]
pub fn verify_access(main: &tauri::WebviewWindow, expected: bool) -> Result<(), String> {
    let menu = main.app_handle().menu();
    let items = menu
        .ok_or("Missing main menu")?
        .items()
        .map_err(|e| e.to_string())?;
    for &id in DESTINATIONS {
        let enabled = items
            .iter()
            .find_map(|item| item.as_submenu()?.get(id))
            .and_then(|item| item.as_menuitem()?.is_enabled().ok());
        if enabled != Some(expected) {
            return Err(format!("Expected {id} enabled={expected}, got {enabled:?}"));
        }
    }
    Ok(())
}

#[derive(Default)]
pub struct Unsaved(AtomicBool);

#[tauri::command]
pub fn protect_changes(app: AppHandle, pending: bool) {
    app.state::<Unsaved>().0.store(pending, Ordering::Release);
}

pub fn confirm_quit(app: &AppHandle) -> bool {
    let active = app
        .state::<crate::studio::SharedStudio>()
        .lock()
        .is_ok_and(|studio| studio.in_practice);
    let event = if active {
        "quit"
    } else if app.state::<Unsaved>().0.load(Ordering::Acquire) {
        "save-before-quit"
    } else {
        return false;
    };
    app.emit_to("main", "menu-command", event).is_ok()
}
