use block2::RcBlock;
use objc2::{
    rc::Retained,
    runtime::{NSObjectProtocol, ProtocolObject},
};
use objc2_app_kit::{NSWorkspace, NSWorkspaceAccessibilityDisplayOptionsDidChangeNotification};
use objc2_foundation::{NSNotification, NSOperationQueue};
use std::ptr::NonNull;
use tauri::{
    AppHandle, Manager,
    utils::config::WindowEffectsConfig,
    window::{Effect, EffectsBuilder},
};

pub fn effects(panel: bool) -> WindowEffectsConfig {
    let glass = EffectsBuilder::new().effect(Effect::LiquidGlassRegular);
    if panel {
        glass.effect(Effect::HudWindow).radius(18.).build()
    } else {
        glass.effect(Effect::Sidebar).build()
    }
}

pub fn appearance() -> &'static str {
    let desktop = NSWorkspace::sharedWorkspace();
    if desktop.accessibilityDisplayShouldReduceTransparency()
        || desktop.accessibilityDisplayShouldIncreaseContrast()
    {
        "document.documentElement.setAttribute('data-solid','')"
    } else {
        "document.documentElement.removeAttribute('data-solid')"
    }
}

pub struct Observer(Retained<ProtocolObject<dyn NSObjectProtocol>>);

pub fn observe(app: AppHandle) -> Observer {
    let refresh = RcBlock::new(move |_: NonNull<NSNotification>| {
        let script = appearance();
        for window in app.webview_windows().values() {
            let _ = window.eval(script);
        }
    });
    let center = NSWorkspace::sharedWorkspace().notificationCenter();
    // The block captures a thread-safe handle. AppKit delivers it on the main queue.
    Observer(unsafe {
        center.addObserverForName_object_queue_usingBlock(
            Some(NSWorkspaceAccessibilityDisplayOptionsDidChangeNotification),
            None,
            Some(&NSOperationQueue::mainQueue()),
            &refresh,
        )
    })
}

impl Drop for Observer {
    fn drop(&mut self) {
        let center = NSWorkspace::sharedWorkspace().notificationCenter();
        // The registration token belongs to this workspace notification center.
        unsafe { center.removeObserver((*self.0).as_ref()) };
    }
}
