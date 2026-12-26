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
    let label = |en, ar| language.text(en, ar);
    // Retain each platform's default predefined titles and mnemonics in English.
    let native = |ar| (language == Language::Ar).then_some(ar);
    let shortcut =
        |id: &str, text: &str, keys: &str| MenuItem::with_id(app, id, text, ready, Some(keys));
    let about = MenuItem::with_id(
        app,
        "about",
        label("About Lisani", "حول لساني"),
        ready,
        None::<&str>,
    )?;
    let settings = shortcut(
        "settings",
        label("Settings…", "الإعدادات…"),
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
                &app.package_info().name,
                true,
                &[
                    &about,
                    &System::separator(app)?,
                    &settings,
                    &System::separator(app)?,
                    &System::services(app, native("الخدمات"))?,
                    &System::separator(app)?,
                    &System::hide(app, native("إخفاء لساني"))?,
                    &System::hide_others(app, native("إخفاء التطبيقات الأخرى"))?,
                    &System::separator(app)?,
                    &System::quit(app, native("إنهاء لساني"))?,
                ],
            )?,
            &Submenu::with_items(
                app,
                label("File", "ملف"),
                true,
                &[
                    &shortcut(
                        "rehearsal",
                        label("New Practice…", "تدريب جديد…"),
                        "CmdOrCtrl+N",
                    )?,
                    &System::separator(app)?,
                    #[cfg(not(target_os = "macos"))]
                    &settings,
                    #[cfg(not(target_os = "linux"))]
                    &System::close_window(app, native("إغلاق النافذة"))?,
                    #[cfg(windows)]
                    &System::quit(app, native("إنهاء لساني"))?,
                ],
            )?,
            &Submenu::with_items(
                app,
                label("Edit", "تحرير"),
                true,
                &[
                    &System::undo(app, native("تراجع"))?,
                    &System::redo(app, native("إعادة"))?,
                    &System::separator(app)?,
                    &System::cut(app, native("قص"))?,
                    &System::copy(app, native("نسخ"))?,
                    &System::paste(app, native("لصق"))?,
                    &System::select_all(app, native("تحديد الكل"))?,
                ],
            )?,
            &Submenu::with_items(
                app,
                label("View", "عرض"),
                true,
                &[
                    &shortcut(
                        "sidebar",
                        label("Toggle Sidebar", "إظهار الشريط الجانبي أو إخفاؤه"),
                        if cfg!(target_os = "macos") {
                            "Cmd+Ctrl+S"
                        } else {
                            "Ctrl+Shift+S"
                        },
                    )?,
                    &System::separator(app)?,
                    &shortcut("today", label("Practice", "التدريب"), "CmdOrCtrl+1")?,
                    &shortcut("breath", label("Breathing", "التنفّس"), "CmdOrCtrl+2")?,
                    &shortcut("progress", label("History", "السجل"), "CmdOrCtrl+3")?,
                    &shortcut("stats", label("Stats", "الإحصاءات"), "CmdOrCtrl+5")?,
                    &shortcut("usage", label("Usage", "الاستخدام"), "CmdOrCtrl+4")?,
                    #[cfg(target_os = "macos")]
                    &System::separator(app)?,
                    #[cfg(target_os = "macos")]
                    &System::fullscreen(app, native("تبديل وضع ملء الشاشة"))?,
                ],
            )?,
            &Submenu::with_id_and_items(
                app,
                WINDOW_SUBMENU_ID,
                label("Window", "نافذة"),
                true,
                &[
                    &System::minimize(app, native("تصغير"))?,
                    &System::maximize(app, native("تكبير"))?,
                    #[cfg(target_os = "macos")]
                    &System::separator(app)?,
                    &System::close_window(app, native("إغلاق النافذة"))?,
                ],
            )?,
            &Submenu::with_id_and_items(
                app,
                HELP_SUBMENU_ID,
                label("Help", "مساعدة"),
                true,
                &[
                    #[cfg(not(target_os = "macos"))]
                    &about,
                    &shortcut(
                        "shortcuts",
                        label("Keyboard Shortcuts", "اختصارات لوحة المفاتيح"),
                        "CmdOrCtrl+/",
                    )?,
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
