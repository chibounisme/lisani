use crate::{breath, dictation, menu};
use tauri::{
    AppHandle, Emitter, Manager, Wry,
    image::Image,
    menu::{Menu, MenuItem, PredefinedMenuItem},
    tray::TrayIconBuilder,
};

struct Items {
    dictate: MenuItem<Wry>,
    cancel: MenuItem<Wry>,
}

const START: &str = "Start Dictation";

fn icon(active: bool) -> Image<'static> {
    let mut pixels = vec![0; 36 * 36 * 4];
    for (i, h) in [5usize, 10, 15, 8, 4].into_iter().enumerate() {
        for y in 18 - h..18 + h {
            for x in 2 + i * 7..6 + i * 7 {
                let j = 4 * (36 * y + x);
                let rgb = if active {
                    [220, 48, 65, 255]
                } else if cfg!(target_os = "macos") {
                    [0, 0, 0, 255]
                } else {
                    [43, 165, 141, 255]
                };
                pixels[j..j + 4].copy_from_slice(&rgb);
            }
        }
    }
    Image::new_owned(pixels, 36, 36)
}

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
    let cancel = item("tray-cancel", "Cancel Dictation")?;
    cancel.set_enabled(false)?;
    let menu = Menu::with_items(
        app,
        &[
            &item("tray-open", "Open Lisani")?,
            &PredefinedMenuItem::separator(app)?,
            &dictate,
            &cancel,
            &PredefinedMenuItem::separator(app)?,
            &item("tray-breath", "Quick Breath")?,
            &item("tray-free", "Speak Freely")?,
            &item("tray-call", "Practice Call")?,
            &PredefinedMenuItem::separator(app)?,
            &item("tray-settings", "Settings…")?,
            &item("tray-quit", "Quit Lisani")?,
        ],
    )?;
    TrayIconBuilder::with_id("lisani")
        .icon_templated(icon(false))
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
    app.manage(Items { dictate, cancel });
    Ok(())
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
        let _ = items
            .dictate
            .set_enabled(matches!(state, Status::Idle | Status::Recording));
        let _ = items.cancel.set_enabled(state != Status::Idle);
    }
    if let Some(tray) = app.tray_by_id("lisani") {
        let _ = if state == Status::Recording {
            tray.set_icon(Some(icon(true)))
        } else {
            tray.set_icon_templated(Some(icon(false)))
        };
        let _ = tray.set_tooltip(Some(tooltip));
    }
}
