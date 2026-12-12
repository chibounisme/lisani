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
    if !studio::lock(&studio)?.idle() {
        return Err("The microphone check did not release its session.".into());
    }
    let app = window.app_handle();
    dictation::trigger(app, "dictate").map_err(|e| e.to_string())?;
    if !with_model {
        return Ok(());
    }
    // Evaluating JavaScript here could wake the hidden webview and mask a missed shortcut.
    let deadline = Instant::now() + Duration::from_secs(12);
    while !indicator::has_caption(app) {
        if Instant::now() >= deadline {
            return Err(if studio::lock(&studio)?.capturing() {
                "No live words reached the dictation indicator."
            } else {
                "The dictation shortcut did not open the input."
            }
            .into());
        }
        thread::sleep(Duration::from_millis(50));
    }
    indicator::verify_caption(app)?;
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

pub(super) fn blocked(window: &WebviewWindow) -> Result<(), String> {
    window.hide().map_err(|e| e.to_string())?;
    dictation::trigger(window.app_handle(), "dictate-hold").map_err(|e| e.to_string())?;
    let deadline = Instant::now() + Duration::from_secs(4);
    while !window.is_visible().map_err(|e| e.to_string())? {
        if Instant::now() >= deadline {
            return Err("A shortcut left the manual dictation screen hidden.".into());
        }
        thread::sleep(Duration::from_millis(50));
    }
    if !studio::lock(&window.state::<studio::SharedStudio>())?.idle() {
        return Err("A shortcut started a microphone test without permission.".into());
    }
    dictation::trigger(window.app_handle(), "dictation-release").map_err(|e| e.to_string())?;
    window
        .eval("window.manualReopened = true")
        .map_err(|e| e.to_string())
}

pub(super) fn reopen(window: &WebviewWindow) -> Result<(), String> {
    window.hide().map_err(|e| e.to_string())?;
    dictation::trigger(window.app_handle(), "dictate").map_err(|e| e.to_string())?;
    if !window.is_visible().map_err(|e| e.to_string())? {
        return Err("A second shortcut left the current preview hidden.".into());
    }
    window
        .eval("window.previewReopened = true")
        .map_err(|e| e.to_string())
}
