use tauri::{
    AppHandle, Manager, WebviewUrl, WebviewWindow, WebviewWindowBuilder, Wry,
    webview::{NewWindowResponse, PermissionResponse},
};

type Builder<'a> = WebviewWindowBuilder<'a, Wry, AppHandle>;

pub fn build<'a>(
    app: &'a AppHandle,
    label: &str,
    configure: impl FnOnce(Builder<'a>) -> Builder<'a>,
) -> tauri::Result<WebviewWindow> {
    let main = app
        .get_webview_window("main")
        .ok_or(tauri::Error::WindowNotFound)?
        .url()?;
    let builder = WebviewWindowBuilder::new(app, label, WebviewUrl::App("index.html".into()));
    #[cfg(target_os = "macos")]
    let builder = builder
        .transparent(true)
        .hidden_title(true)
        .effects(crate::material::effects(label == crate::indicator::LABEL));
    let view = configure(builder)
        .visible(false)
        .focused(false)
        .accept_first_mouse(true)
        .disable_drag_drop_handler()
        .on_permission_request(|_, _| PermissionResponse::Deny)
        .on_new_window(|_, _| NewWindowResponse::Deny)
        .on_navigation(move |url| {
            url.scheme() == main.scheme()
                && url.host_str() == main.host_str()
                && url.port() == main.port()
                && matches!(url.path(), "/" | "/index.html")
        })
        .build()?;
    #[cfg(not(target_os = "macos"))]
    if let Err(error) = view.remove_menu() {
        let _ = view.destroy();
        return Err(error);
    }
    Ok(view)
}
