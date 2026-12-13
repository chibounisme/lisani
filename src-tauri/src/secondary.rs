use tauri::{
    AppHandle, Manager, WebviewUrl, WebviewWindow, WebviewWindowBuilder, Wry,
    webview::{NewWindowResponse, PermissionResponse},
};

type Builder<'a> = WebviewWindowBuilder<'a, Wry, AppHandle>;

#[cfg(target_os = "linux")]
#[derive(Default)]
pub struct Profiles(std::sync::Mutex<Option<tempfile::TempDir>>);

#[cfg(target_os = "linux")]
impl Profiles {
    fn directory(&self, label: &str) -> std::io::Result<std::path::PathBuf> {
        use std::os::unix::fs::PermissionsExt;
        let mut root = self
            .0
            .lock()
            .map_err(|_| std::io::Error::other("Window profiles unavailable"))?;
        let dir = match &*root {
            Some(dir) => dir,
            None => root.insert(
                tempfile::Builder::new()
                    .permissions(std::fs::Permissions::from_mode(0o700))
                    .tempdir()?,
            ),
        };
        Ok(dir.path().join(label))
    }

    pub fn clear(&self) {
        if let Ok(mut root) = self.0.lock() {
            root.take();
        }
    }
}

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
    // Tauri registers app URLs once per data directory. WebKitGTK incognito
    // windows would replace that context and lose its handlers on reopen.
    #[cfg(target_os = "linux")]
    let builder = builder.data_directory(app.state::<Profiles>().directory(label)?);
    #[cfg(not(target_os = "linux"))]
    let builder = builder.incognito(label == crate::indicator::LABEL || cfg!(feature = "smoke"));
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

#[cfg(all(target_os = "linux", test))]
#[test]
fn private_profiles_reopen_separately_and_disappear_at_exit() {
    use std::os::unix::fs::PermissionsExt;
    let profiles = Profiles::default();
    let indicator = profiles.directory(crate::indicator::LABEL).unwrap();
    let root = indicator.parent().unwrap();
    assert_eq!(root.metadata().unwrap().permissions().mode() & 0o077, 0);
    assert_ne!(profiles.directory(crate::breath::LABEL).unwrap(), indicator);
    assert_eq!(
        profiles.directory(crate::indicator::LABEL).unwrap(),
        indicator
    );
    profiles.clear();
    assert!(!root.exists());
}
