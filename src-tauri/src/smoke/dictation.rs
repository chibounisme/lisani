use crate::{dictation, indicator, studio};
use std::{
    thread,
    time::{Duration, Instant},
};
use tauri::{Manager, WebviewWindow};

fn hide(window: &WebviewWindow) -> Result<(), String> {
    window.hide().map_err(|e| e.to_string())?;
    super::wait_for(
        window,
        "document.hidden",
        "The main window remained visible.",
    )
}

pub(super) fn start(
    window: &WebviewWindow,
    with_model: bool,
    dwell: Duration,
) -> Result<(), String> {
    if cfg!(target_os = "macos") {
        hide(window)?;
    }
    if !dwell.is_zero() {
        println!(
            "Checking dictation after {} seconds hidden",
            dwell.as_secs()
        );
        thread::sleep(dwell);
        if window.is_visible().map_err(|e| e.to_string())? {
            return Err("The window was brought forward during the idle check.".into());
        }
    }
    let studio = window.state::<studio::SharedStudio>();
    let recording = {
        let state = studio::lock(&studio)?;
        if !state.idle() {
            return Err("The microphone check did not release its session.".into());
        }
        studio::input::dictation_ids(&state)
            .ok_or("No recording ID available for dictation.")?
            .0
    };
    let app = window.app_handle();
    dictation::trigger(app, "dictate").map_err(|e| e.to_string())?;
    if !with_model {
        return Ok(());
    }
    // Evaluating JavaScript here could wake the hidden webview and mask a missed shortcut.
    let deadline = Instant::now() + Duration::from_secs(12);
    loop {
        let signal = indicator::has_signal(app);
        let preview = studio::input::current(&studio, recording)
            .is_ok_and(|meter| meter.has_preview("Thursday"));
        if signal && (preview || !cfg!(target_os = "macos")) {
            break;
        }
        if Instant::now() >= deadline {
            return Err(if !studio::lock(&studio)?.capturing() {
                "The dictation shortcut did not open the input."
            } else if !signal {
                "No microphone signal reached the dictation indicator."
            } else {
                "The native dictation preview did not recognize the test phrase."
            }
            .into());
        }
        thread::sleep(Duration::from_millis(50));
    }
    indicator::verify_signal(app)?;
    if cfg!(target_os = "macos") && window.is_visible().map_err(|e| e.to_string())? {
        return Err("Dictation unexpectedly brought the main window forward.".into());
    }
    window
        .eval("window.dictationStarted()")
        .map_err(|e| e.to_string())
}

pub(super) fn finish(window: &WebviewWindow, cancel: bool) -> Result<(), String> {
    let app = window.app_handle();
    let event = if cancel {
        "dictation-cancel"
    } else {
        "dictation-stop"
    };
    dictation::trigger(app, event).map_err(|e| e.to_string())?;
    indicator::check_cleared(app, cancel)
}

pub(super) fn interrupt(window: &WebviewWindow) -> Result<(), String> {
    let app = window.app_handle();
    app.get_webview_window(indicator::LABEL)
        .ok_or("Missing dictation indicator")?
        .destroy()
        .map_err(|e| e.to_string())?;
    super::wait_for(
        window,
        "!!document.querySelector('.shell:not([inert])')",
        "Losing the indicator did not end dictation.",
    )?;
    indicator::check_cleared(app, true)?;
    if cfg!(target_os = "macos") && window.is_visible().map_err(|e| e.to_string())? {
        return Err("Losing the indicator took focus from the destination.".into());
    }
    crate::tray::reveal(app);
    Ok(())
}
