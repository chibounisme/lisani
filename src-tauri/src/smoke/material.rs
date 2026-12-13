use objc2::runtime::{AnyClass, NSObjectProtocol};
use objc2_app_kit::{NSView, NSWindow, NSWorkspace};
use std::{sync::mpsc, time::Duration};
use tauri::WebviewWindow;

fn has_material(view: &NSView, class: &AnyClass) -> bool {
    view.isKindOfClass(class)
        || view
            .subviews()
            .iter()
            .any(|child| has_material(&child, class))
}

pub(crate) fn verify(window: &WebviewWindow) -> Result<(), String> {
    let (tx, rx) = mpsc::channel();
    let copy = window.clone();
    window
        .run_on_main_thread(move || {
            let effect = AnyClass::get(c"NSGlassEffectView")
                .or_else(|| AnyClass::get(c"NSVisualEffectView"));
            let present = copy.ns_window().ok().and_then(|ptr| {
                // The live Tauri window owns this NSWindow on the main thread.
                let native = unsafe { ptr.cast::<NSWindow>().as_ref() }?;
                let content = native.contentView()?;
                Some(has_material(&content, effect?))
            });
            let workspace = NSWorkspace::sharedWorkspace();
            let solid = workspace.accessibilityDisplayShouldReduceTransparency()
                || workspace.accessibilityDisplayShouldIncreaseContrast();
            let _ = tx.send((present, solid));
        })
        .map_err(|err| err.to_string())?;
    let (present, solid) = rx
        .recv_timeout(Duration::from_secs(4))
        .map_err(|err| err.to_string())?;
    if present != Some(true) {
        return Err(format!("Missing native material in {}", window.label()));
    }
    super::wait_for(
        window,
        &format!("document.documentElement.hasAttribute('data-solid') === {solid}"),
        "Window ignored Reduce Transparency.",
    )
}
