use super::{Display, LABEL, UNAVAILABLE};
use tauri::{AppHandle, Manager, WebviewWindow};

const WIDTH: f64 = 360.0;
const HEIGHT: f64 = 110.0;

pub(super) fn build(app: &AppHandle) -> Result<WebviewWindow, &'static str> {
    let screen = app
        .primary_monitor()
        .map_err(|_| UNAVAILABLE)?
        .ok_or(UNAVAILABLE)?;
    let area = screen.work_area();
    let origin = area.position.to_logical::<f64>(screen.scale_factor());
    let size = area.size.to_logical::<f64>(screen.scale_factor());
    crate::secondary::build(app, LABEL, |builder| {
        builder
            .title("Lisani dictation")
            .focusable(false)
            .skip_taskbar(true)
            .always_on_top(true)
            .visible_on_all_workspaces(true)
            .decorations(false)
            .resizable(false)
            .minimizable(false)
            .maximizable(false)
            .inner_size(WIDTH, HEIGHT)
            .position(
                origin.x + ((size.width - WIDTH) / 2.0).max(0.0),
                origin.y + (size.height - HEIGHT - 16.0).max(0.0),
            )
            .incognito(true)
            .content_protected(true)
    })
    .map_err(|_| UNAVAILABLE)
}

pub(super) fn reveal(view: WebviewWindow, id: u64) -> Result<(), &'static str> {
    let app = view.app_handle().clone();
    app.run_on_main_thread(move || {
        let display = view.state::<Display>();
        if display.active(id) && show_without_focus(&view).is_err() {
            let _ = view.destroy();
        }
    })
    .map_err(|_| UNAVAILABLE)
}

#[cfg(target_os = "macos")]
fn show_without_focus(view: &WebviewWindow) -> tauri::Result<()> {
    let ptr = view.ns_window()?;
    // Tauri lends the live NSWindow on the main thread. Normal show requests key status.
    let window = unsafe { &*ptr.cast::<objc2_app_kit::NSWindow>() };
    window.orderFrontRegardless();
    Ok(())
}

#[cfg(windows)]
fn show_without_focus(view: &WebviewWindow) -> tauri::Result<()> {
    #[link(name = "user32")]
    unsafe extern "system" {
        fn ShowWindow(window: *mut std::ffi::c_void, cmd: i32) -> i32;
    }
    const SW_SHOWNOACTIVATE: i32 = 4;
    let handle = view.hwnd()?;
    // Use only this webview's live HWND on its owning thread, without activating the window.
    unsafe { ShowWindow(handle.0, SW_SHOWNOACTIVATE) };
    Ok(())
}

#[cfg(not(any(windows, target_os = "macos")))]
fn show_without_focus(view: &WebviewWindow) -> tauri::Result<()> {
    view.show()
}
