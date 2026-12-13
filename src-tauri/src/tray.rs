use crate::{breath, dictation, menu, shortcut};
use tauri::{
    AppHandle, Emitter, Manager, Wry,
    menu::{Menu, MenuItem, PredefinedMenuItem},
    tray::TrayIconBuilder,
};

mod icon;

struct Items {
    dictate: MenuItem<Wry>,
    cancel: MenuItem<Wry>,
    review: MenuItem<Wry>,
}

const START: &str = "Start Dictation";

pub fn reveal(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
    }
}

pub fn install(app: &AppHandle) -> tauri::Result<()> {
    let item = |id: &str, text: &str| MenuItem::with_id(app, id, text, true, None::<&str>);
    let dictate = item("tray-dictate", START)?;
    dictate.set_enabled(shortcut::enabled(app))?;
    let cancel = item("tray-cancel", "Cancel Dictation")?;
    cancel.set_enabled(false)?;
    let review = item("tray-review-last", "Review Last Dictation")?;
    review.set_enabled(false)?;
    let menu = Menu::with_items(
        app,
        &[
            &item("tray-open", "Open Lisani")?,
            &PredefinedMenuItem::separator(app)?,
            &dictate,
            &cancel,
            &review,
            &PredefinedMenuItem::separator(app)?,
            &item("tray-breath", "Quick Breath")?,
            &item("tray-call", "Practice Call")?,
            &PredefinedMenuItem::separator(app)?,
            &item("tray-settings", "Settings…")?,
            &item("tray-quit", "Quit Lisani")?,
        ],
    )?;
    TrayIconBuilder::with_id("lisani")
        .icon_templated(icon::status(false))
        .tooltip("Lisani")
        .menu(&menu)
        .show_menu_on_left_click(true)
        .on_menu_event(|app, event| {
            let Some(action) = event.id().as_ref().strip_prefix("tray-") else {
                return;
            };
            match action {
                "breath" => breath::open(app),
                "dictate" => {
                    let _ = dictation::trigger(app, "dictate");
                }
                "cancel" => {
                    let _ = dictation::trigger(app, "dictation-cancel");
                }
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
    app.manage(Items {
        dictate,
        cancel,
        review,
    });
    Ok(())
}

pub fn review_available(app: &AppHandle, available: bool) {
    if let Some(items) = app.try_state::<Items>() {
        let _ = items.review.set_enabled(available);
    }
}

#[derive(PartialEq)]
pub enum Status {
    Idle,
    Starting,
    Recording,
    Finishing,
}

pub fn status(app: &AppHandle, state: Status) {
    let (title, tooltip) = match state {
        Status::Idle => (START, "Lisani"),
        Status::Starting => ("Starting Dictation…", "Lisani · Starting dictation"),
        Status::Recording => ("Stop Dictation", "Lisani · Dictating"),
        Status::Finishing => ("Finishing Dictation…", "Lisani · Finishing dictation"),
    };
    if let Some(items) = app.try_state::<Items>() {
        let _ = items.dictate.set_text(title);
        let _ = items.dictate.set_enabled(
            state == Status::Recording || state == Status::Idle && shortcut::enabled(app),
        );
        let _ = items.cancel.set_enabled(state != Status::Idle);
    }
    if let Some(tray) = app.tray_by_id("lisani") {
        let _ = if state == Status::Recording {
            tray.set_icon(Some(icon::status(true)))
        } else {
            tray.set_icon_templated(Some(icon::status(false)))
        };
        let _ = tray.set_tooltip(Some(tooltip));
    }
}
