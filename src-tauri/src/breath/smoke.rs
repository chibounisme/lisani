use super::{LABEL, open, show};
use crate::{
    smoke::{check_access, wait_for},
    studio, tray,
};
use std::{thread, time::Duration};
use tauri::{AppHandle, Manager, WebviewWindow};

fn panel(app: &AppHandle) -> Result<WebviewWindow, String> {
    open(app);
    for _ in 0..120 {
        if let Some(panel) = app.get_webview_window(LABEL) {
            wait_for(
                &panel,
                "document.activeElement?.matches('.breath h1')",
                "The break did not open with its heading focused.",
            )?;
            return Ok(panel);
        }
        thread::sleep(Duration::from_millis(50));
    }
    Err("No Quick breath window opened.".into())
}

fn closed(app: &AppHandle) -> Result<(), String> {
    for _ in 0..80 {
        if app.get_webview_window(LABEL).is_none() {
            return Ok(());
        }
        thread::sleep(Duration::from_millis(50));
    }
    Err("The break stayed open.".into())
}

pub fn verify(main: &WebviewWindow) -> Result<(), String> {
    let app = main.app_handle();
    main.hide().map_err(|e| e.to_string())?;
    let view = panel(app)?;
    #[cfg(target_os = "macos")]
    crate::smoke::material::verify(&view)?;
    check_access(&view)?;
    view.eval(
        r#"Promise.all(["history", "provider_status", "begin_session"].map(command =>
           window.__TAURI_INTERNALS__.invoke(command).then(
             () => false, e => String(e).includes("not allowed"))
        )).then(checks => window.denied = checks.every(Boolean))"#,
    )
    .map_err(|e| e.to_string())?;
    wait_for(
        &view,
        "window.denied === true",
        "The panel had access to practice commands.",
    )?;
    main.eval(
        r#"window.__TAURI_INTERNALS__.invoke("finish_breath", {action: "done"})
            .then(() => window.deniedClose = false,
                  error => window.deniedClose = String(error).includes("not allowed"))"#,
    )
    .map_err(|e| e.to_string())?;
    wait_for(
        main,
        "window.deniedClose === true",
        "Main had access to the panel command.",
    )?;
    show(app).map_err(|e| e.to_string())?;
    wait_for(
        &view,
        "window.denied === true",
        "Reopening replaced the break.",
    )?;
    view.eval("window.dispatchEvent(new KeyboardEvent('keydown', {key: 'Escape'}))")
        .map_err(|e| e.to_string())?;
    closed(app)?;
    if main.is_visible().map_err(|e| e.to_string())?
        || !studio::lock(&app.state::<studio::SharedStudio>())?.idle()
    {
        return Err("Dismissing the break opened Lisani or started practice.".into());
    }
    tray::reveal(app);
    Ok(())
}

pub fn start_pacing(main: &WebviewWindow) -> Result<(), String> {
    let app = main.app_handle();
    main.hide().map_err(|e| e.to_string())?;
    let view = panel(app)?;
    view.eval("document.querySelector('.breath-actions button:last-child').click()")
        .map_err(|e| e.to_string())?;
    closed(app)?;
    wait_for(
        main,
        r#"!!document.querySelector('main[aria-label="Pace a sentence"]')"#,
        "The selected exercise did not open.",
    )?;
    if !main.is_visible().map_err(|e| e.to_string())? {
        return Err("The selected exercise stayed hidden.".into());
    }
    let shared = app.state::<studio::SharedStudio>();
    let session = {
        let studio = studio::lock(&shared)?;
        if !studio.in_practice || studio.capturing() {
            return Err("Expected practice with the microphone off.".into());
        }
        studio.session.clone()
    };
    let view = panel(app)?;
    view.eval("document.querySelector('.breath-actions button:first-child').click()")
        .map_err(|e| e.to_string())?;
    closed(app)?;
    session.check()?;
    wait_for(
        main,
        "!!document.querySelector('.drills')",
        "The break replaced active practice.",
    )?;
    panel(app)?;
    main.eval(
        r#"window.__TAURI_INTERNALS__.invoke("start_recording", {deviceId: "lisani-fixture"})
            .then(() => window.captureStarted = true)"#,
    )
    .map_err(|e| e.to_string())?;
    wait_for(
        main,
        "window.captureStarted === true",
        "Recording could not start while Quick breath was open.",
    )?;
    closed(app).map_err(|_| "Quick breath stayed open over an active recording.")?;
    tauri::async_runtime::block_on(studio::input::cancel_recording(shared.clone()))?;
    session.check()?;
    let pending = studio::lock(&shared)?.prepare_capture()?;
    main.hide().map_err(|e| e.to_string())?;
    show(app).map_err(|e| e.to_string())?;
    if app.get_webview_window(LABEL).is_some() || !main.is_visible().map_err(|e| e.to_string())? {
        return Err("Quick breath obscured a pending recording.".into());
    }
    pending.check()?;
    Ok(())
}
