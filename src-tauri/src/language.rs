use crate::{menu, tray};
use serde::Deserialize;
use std::sync::atomic::{AtomicBool, Ordering};
use tauri::{AppHandle, Manager, Runtime};

#[derive(Clone, Copy, Deserialize, Eq, PartialEq)]
#[serde(rename_all = "lowercase")]
pub enum Language {
    En,
    Ar,
}

// The main window owns the preference. Native prompts and menus use its current value.
#[derive(Default)]
pub struct Current {
    arabic: AtomicBool,
}

impl Language {
    pub fn current<R: Runtime>(app: &AppHandle<R>) -> Self {
        if app.state::<Current>().arabic.load(Ordering::Relaxed) {
            Self::Ar
        } else {
            Self::En
        }
    }

    pub fn text(self, en: &'static str, ar: &'static str) -> &'static str {
        match self {
            Self::En => en,
            Self::Ar => ar,
        }
    }
}

fn refresh_main_menu<R: Runtime>(app: &AppHandle<R>, language: Language) -> tauri::Result<()> {
    let menu = menu::build(app, language)?;
    #[cfg(target_os = "macos")]
    app.set_menu(menu)?;
    #[cfg(not(target_os = "macos"))]
    app.get_webview_window("main")
        .ok_or(tauri::Error::WindowNotFound)?
        .set_menu(menu)?;
    Ok(())
}

pub fn refresh_menus<R: Runtime>(app: &AppHandle<R>, language: Language) -> tauri::Result<()> {
    let main = refresh_main_menu(app, language);
    if let Some(tray) = app.tray_by_id("lisani") {
        tray.set_menu(Some(tray::menu(app, language)?))?;
    }
    main
}

#[tauri::command]
pub fn set_app_language(app: AppHandle, language: Language) -> tauri::Result<()> {
    // Retry even the current language after a partial refresh. A menu failure
    // must not leave key prompts in the previous language.
    let menus = refresh_menus(&app, language);
    app.state::<Current>()
        .arabic
        .store(language == Language::Ar, Ordering::Relaxed);
    menus
}
