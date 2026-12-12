#[cfg(test)]
mod tests;

use crate::studio;
use serde::Serialize;
use std::{sync::Mutex, time::Duration};
use tauri::{Manager, State, ipc::Channel};
use tauri_plugin_updater::{Update, UpdaterExt};

const UNAVAILABLE: &str = "This local build has no signed update channel.";
const FAILED: &str = "Couldn’t check for an update. Check your connection or try again later.";
const CHECK_AGAIN: &str = "Check for updates again before installing.";
const IN_USE: &str = "Finish practice and close any playback before installing.";

#[derive(Default)]
pub struct Pending(Mutex<Option<Update>>);

#[derive(Serialize)]
pub struct ChannelInfo {
    version: String,
    enabled: bool,
}

#[derive(Serialize)]
pub struct Release {
    version: String,
    notes: String,
}

const ASSETS: &str = include_str!("../resources/update-assets.json");

fn asset() -> Option<String> {
    let files: std::collections::HashMap<String, String> = serde_json::from_str(ASSETS).ok()?;
    files.get(&tauri_plugin_updater::target()?).cloned()
}

fn valid_url(url: &str, version: &str) -> bool {
    asset().is_some_and(|name| {
        url == format!("https://github.com/chibounisme/lisani/releases/download/v{version}/{name}")
    })
}

#[tauri::command]
pub fn update_info(app: tauri::AppHandle) -> ChannelInfo {
    let enabled = app
        .config()
        .plugins
        .0
        .get("updater")
        .and_then(|c| c.get("pubkey"))
        .and_then(|v| v.as_str())
        .is_some_and(|s| !s.trim().is_empty());
    ChannelInfo {
        version: app.package_info().version.to_string(),
        enabled: enabled && asset().is_some(),
    }
}

fn configured<R: tauri::Runtime>(
    app: &tauri::AppHandle<R>,
) -> tauri_plugin_updater::Result<tauri_plugin_updater::Updater> {
    app.updater_builder()
        .version_comparator(|current, release| {
            release.version > current
                && release.version.pre.is_empty()
                && release.version.build.is_empty()
        })
        .configure_client(|client| {
            client
                .https_only(true)
                .connect_timeout(Duration::from_secs(10))
                .read_timeout(Duration::from_secs(30))
        })
        .timeout(Duration::from_secs(20))
        .build()
}

#[tauri::command]
pub async fn check_update(
    app: tauri::AppHandle,
    state: State<'_, Pending>,
) -> Result<Option<Release>, &'static str> {
    if !update_info(app.clone()).enabled {
        return Err(UNAVAILABLE);
    }
    *state.0.lock().map_err(|_| FAILED)? = None;
    let updater = configured(&app).map_err(|_| FAILED)?;
    let Some(mut update) = updater.check().await.map_err(|_| FAILED)? else {
        return Ok(None);
    };
    if !valid_url(update.download_url.as_str(), &update.version)
        || update.signature.trim().is_empty()
    {
        return Err("This release is missing a valid Lisani download or signature.");
    }
    update.timeout = Some(Duration::from_secs(300));
    let release = Release {
        version: update.version.clone(),
        notes: update
            .body
            .as_deref()
            .unwrap_or_default()
            .chars()
            .take(2000)
            .collect(),
    };
    *state.0.lock().map_err(|_| FAILED)? = Some(update);
    Ok(Some(release))
}

#[tauri::command]
pub async fn install_update<R: tauri::Runtime>(
    app: tauri::AppHandle<R>,
    state: State<'_, Pending>,
    version: String,
    progress: Channel<u64>,
) -> Result<(), &'static str> {
    let studio = app.state::<studio::SharedStudio>();
    if !studio::lock(&studio)?.idle() {
        return Err(IN_USE);
    }
    let update = state
        .0
        .lock()
        .map_err(|_| CHECK_AGAIN)?
        .take()
        .filter(|update| update.version == version)
        .ok_or(CHECK_AGAIN)?;
    let mut count = 0;
    let mut sent = 0;
    let bytes = update
        .download(
            |chunk, _| {
                count += chunk as u64;
                if count - sent >= 256 * 1024 {
                    sent = count;
                    let _ = progress.send(count);
                }
            },
            || {},
        )
        .await
        .map_err(|_| "Couldn’t download and verify the update. Your current app is unchanged.")?;
    {
        let mut audio = studio::lock(&studio)?;
        if !audio.idle() {
            return Err(IN_USE);
        }
        audio.installing = true;
    }
    let installed = tauri::async_runtime::spawn_blocking(move || update.install(bytes)).await;
    if !matches!(installed, Ok(Ok(()))) {
        studio::lock(&studio)?.installing = false;
        return Err("Couldn’t install the update. Check installation permissions and disk space.");
    }
    app.request_restart();
    Ok(())
}
