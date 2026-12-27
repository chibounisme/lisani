use crate::capture;

#[tauri::command]
pub fn microphone_access() -> &'static str {
    #[cfg(target_os = "macos")]
    {
        capture::permission::access()
    }
    #[cfg(not(target_os = "macos"))]
    {
        "unknown"
    }
}

#[tauri::command]
pub async fn request_microphone_access() -> Result<&'static str, &'static str> {
    #[cfg(target_os = "macos")]
    {
        tauri::async_runtime::spawn_blocking(capture::permission::request)
            .await
            .map_err(|_| "error.requestMic")?
    }
    #[cfg(not(target_os = "macos"))]
    Ok(microphone_access())
}

#[tauri::command]
pub async fn open_microphone_settings() -> Result<(), &'static str> {
    #[cfg(any(target_os = "macos", windows))]
    {
        if cfg!(any(test, feature = "smoke")) {
            return Ok(());
        }
        #[cfg(target_os = "macos")]
        let page = "x-apple.systempreferences:com.apple.settings.PrivacySecurity.extension?Privacy_Microphone";
        #[cfg(windows)]
        let page = "ms-settings:privacy-microphone";
        tauri::async_runtime::spawn_blocking(move || open::that(page))
            .await
            .ok()
            .and_then(Result::ok)
            .ok_or("error.micSettings")
    }
    #[cfg(not(any(target_os = "macos", windows)))]
    Err("error.checkInput")
}

#[tauri::command]
pub async fn microphones() -> Result<Vec<capture::Input>, &'static str> {
    capture::inputs()
}
