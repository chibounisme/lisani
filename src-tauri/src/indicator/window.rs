use super::{Anchor, Display, LABEL, UNAVAILABLE};
use tauri::{AppHandle, Manager, WebviewWindow};

pub(super) const WIDTH: f64 = 160.0;
pub(super) const HEIGHT: f64 = 36.0;

pub(super) fn build(app: &AppHandle) -> Result<WebviewWindow, &'static str> {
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
            .content_protected(true)
    })
    .map_err(|_| UNAVAILABLE)
}

pub(super) fn update(
    view: WebviewWindow,
    id: u64,
    anchor: Anchor,
    reveal: bool,
) -> Result<(), &'static str> {
    #[cfg(not(target_os = "macos"))]
    if !reveal {
        return Ok(());
    }
    #[cfg(target_os = "macos")]
    let anchor = if reveal {
        anchor
    } else {
        let Some(moved) = view.state::<Display>().track(
            id,
            anchor,
            std::time::Instant::now(),
            super::macos::current,
        ) else {
            return Ok(());
        };
        moved
    };
    let app = view.app_handle().clone();
    app.run_on_main_thread(move || {
        let display = view.state::<Display>();
        if !display.active(id) {
            return;
        }
        #[cfg(target_os = "macos")]
        let shown = place(&view, anchor, reveal);
        #[cfg(not(target_os = "macos"))]
        let shown = place(&view, anchor).and_then(|_| show_without_focus(&view));
        if reveal {
            let visible = shown.is_ok() && view.is_visible().unwrap_or(false);
            if let Ok(mut session) = display.0.lock() {
                session.presented(id, visible);
            }
        }
    })
    .map_err(|_| UNAVAILABLE)
}

#[cfg(target_os = "macos")]
fn place(view: &WebviewWindow, anchor: Anchor, reveal: bool) -> tauri::Result<()> {
    let ptr = view.ns_window()?;
    // Tauri lends the live NSWindow on the main thread. Normal show requests key status.
    let window = unsafe { &*ptr.cast::<objc2_app_kit::NSWindow>() };
    let main = objc2::MainThreadMarker::new().ok_or(tauri::Error::WindowNotFound)?;
    super::macos::place(window, anchor, main).ok_or(tauri::Error::WindowNotFound)?;
    if reveal {
        super::macos::configure(window);
        window.orderFrontRegardless();
    }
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

#[cfg(target_os = "linux")]
fn show_without_focus(view: &WebviewWindow) -> tauri::Result<()> {
    use gtk::prelude::WidgetExt;
    // Tauri queues show() on GTK. Reveal on the main thread before checking visibility.
    view.gtk_window()?.show_all();
    Ok(())
}

#[cfg(windows)]
pub(super) fn foreground() -> Anchor {
    #[link(name = "user32")]
    unsafe extern "system" {
        fn GetForegroundWindow() -> *mut std::ffi::c_void;
        fn GetWindowRect(handle: *mut std::ffi::c_void, rect: *mut [i32; 4]) -> i32;
    }
    let mut bounds = [0; 4];
    // The foreground HWND is borrowed. GetWindowRect writes the four LONGs of a RECT.
    unsafe {
        let handle = GetForegroundWindow();
        if handle.is_null() || GetWindowRect(handle, &mut bounds) == 0 {
            return Anchor::default();
        }
    }
    let [l, t, r, b] = bounds.map(f64::from);
    Anchor {
        window: super::placement::Rect::new(l, t, r - l, b - t),
        input: None,
    }
}

#[cfg(not(target_os = "macos"))]
fn place(view: &WebviewWindow, anchor: Anchor) -> tauri::Result<()> {
    use super::placement::{Rect, position};
    let center = anchor
        .window
        .map(|w| (w.x + w.width / 2., w.y + w.height / 2.))
        .or_else(|| view.cursor_position().ok().map(|p| (p.x, p.y)));
    let screen = center
        .and_then(|(x, y)| view.monitor_from_point(x, y).ok().flatten())
        .or(view.primary_monitor()?);
    let screen = screen.ok_or(tauri::Error::WindowNotFound)?;
    let area = screen.work_area();
    let scale = screen.scale_factor();
    let rect = Rect::new(
        area.position.x.into(),
        area.position.y.into(),
        area.size.width.into(),
        area.size.height.into(),
    );
    let area = rect.ok_or(tauri::Error::WindowNotFound)?;
    let (x, y) = position(anchor, &[area], WIDTH * scale, HEIGHT * scale, 16. * scale)
        .ok_or(tauri::Error::WindowNotFound)?;
    view.set_position(tauri::PhysicalPosition::new(
        x.round() as i32,
        y.round() as i32,
    ))
}
