use tauri::{
    AppHandle, Emitter,
    menu::{Menu, MenuEvent, MenuItem, PredefinedMenuItem},
};

pub fn build(app: &AppHandle) -> tauri::Result<Menu<tauri::Wry>> {
    let menu = Menu::default(app)?;
    #[cfg(target_os = "linux")]
    menu.prepend(&tauri::menu::Submenu::new(app, "File", true)?)?;
    #[cfg(not(target_os = "macos"))]
    menu.insert(&tauri::menu::Submenu::new(app, "View", true)?, 2)?;
    let shortcut =
        |id: &str, label: &str, keys: &str| MenuItem::with_id(app, id, label, true, Some(keys));
    for (i, item) in menu.items()?.iter().enumerate() {
        let Some(submenu) = item.as_submenu() else {
            continue;
        };
        let name = submenu.text()?.replace('&', "");
        // The first predefined item opens a separate OS panel without our update controls.
        if (cfg!(target_os = "macos") && i == 0) || (!cfg!(target_os = "macos") && name == "Help") {
            submenu.remove_at(0)?;
            submenu.prepend(&MenuItem::with_id(
                app,
                "about",
                "About Lisani",
                true,
                None::<&str>,
            )?)?;
        }
        if name == "File" && !cfg!(target_os = "macos") {
            submenu.prepend(&shortcut("settings", "Settings…", "Ctrl+,")?)?;
        }
        match name.as_str() {
            _ if cfg!(target_os = "macos") && i == 0 => submenu.insert_items(
                &[
                    &shortcut("settings", "Settings…", "Cmd+,")?,
                    &PredefinedMenuItem::separator(app)?,
                ],
                2,
            )?,
            "File" => submenu.insert_items(
                &[
                    &shortcut("start", "New Practice", "CmdOrCtrl+N")?,
                    &shortcut("rehearsal", "New Rehearsal…", "CmdOrCtrl+Shift+N")?,
                    &PredefinedMenuItem::separator(app)?,
                ],
                0,
            )?,
            "View" => submenu.insert_items(
                &[
                    &shortcut(
                        "sidebar",
                        "Toggle Sidebar",
                        if cfg!(target_os = "macos") {
                            "Cmd+Ctrl+S"
                        } else {
                            "Ctrl+Shift+S"
                        },
                    )?,
                    &PredefinedMenuItem::separator(app)?,
                    &shortcut("today", "Today", "CmdOrCtrl+1")?,
                    &shortcut("practice", "Practice", "CmdOrCtrl+2")?,
                    &shortcut("progress", "Progress", "CmdOrCtrl+3")?,
                    &PredefinedMenuItem::separator(app)?,
                ],
                0,
            )?,
            "Help" => {
                submenu.append(&shortcut("shortcuts", "Keyboard Shortcuts", "CmdOrCtrl+/")?)?
            }
            _ => {}
        }
    }
    Ok(menu)
}

pub fn handle(app: &AppHandle, event: MenuEvent) {
    let id = event.id().as_ref();
    if matches!(
        id,
        "about"
            | "settings"
            | "start"
            | "rehearsal"
            | "sidebar"
            | "today"
            | "practice"
            | "progress"
            | "shortcuts"
    ) {
        let _ = app.emit_to("main", "menu-command", id);
    }
}

pub fn confirm_quit(app: &AppHandle) -> bool {
    use tauri::Manager;
    let active = app
        .state::<crate::studio::SharedStudio>()
        .lock()
        .is_ok_and(|studio| studio.in_practice);
    active && app.emit_to("main", "menu-command", "quit").is_ok()
}
