use tauri::{
    AppHandle, Emitter,
    menu::{Menu, MenuEvent, MenuItem, PredefinedMenuItem},
};

pub fn build(app: &AppHandle) -> tauri::Result<Menu<tauri::Wry>> {
    let menu = Menu::default(app)?;
    let shortcut =
        |id: &str, label: &str, keys: &str| MenuItem::with_id(app, id, label, true, Some(keys));
    for (i, item) in menu.items()?.iter().enumerate() {
        let Some(submenu) = item.as_submenu() else {
            continue;
        };
        match submenu.text()?.as_str() {
            _ if i == 0 => submenu.insert_items(
                &[
                    &shortcut("settings", "Settings…", "Cmd+,")?,
                    &PredefinedMenuItem::separator(app)?,
                ],
                2,
            )?,
            "File" => submenu.insert_items(
                &[
                    &shortcut("start", "New Practice", "Cmd+N")?,
                    &shortcut("rehearsal", "New Rehearsal…", "Cmd+Shift+N")?,
                    &PredefinedMenuItem::separator(app)?,
                ],
                0,
            )?,
            "View" => submenu.insert_items(
                &[
                    &shortcut("sidebar", "Toggle Sidebar", "Cmd+Ctrl+S")?,
                    &PredefinedMenuItem::separator(app)?,
                    &shortcut("today", "Today", "Cmd+1")?,
                    &shortcut("practice", "Practice", "Cmd+2")?,
                    &shortcut("progress", "Progress", "Cmd+3")?,
                    &PredefinedMenuItem::separator(app)?,
                ],
                0,
            )?,
            "Help" => submenu.append(&shortcut("shortcuts", "Keyboard Shortcuts", "Cmd+/")?)?,
            _ => {}
        }
    }
    Ok(menu)
}

pub fn handle(app: &AppHandle, event: MenuEvent) {
    let id = event.id().as_ref();
    if matches!(
        id,
        "settings"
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
