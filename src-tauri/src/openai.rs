mod credentials;
use credentials::Edit;
#[cfg(test)]
pub use credentials::validate_key;
#[cfg(any(test, feature = "smoke"))]
mod fixture;
#[cfg(any(test, feature = "smoke"))]
pub use fixture::Fixture;
mod keys;
pub use keys::{Provider, check_conversation_key, clear, contains_credential, conversation_key};
#[cfg(target_os = "linux")]
mod linux;
#[cfg(target_os = "macos")]
mod macos;
#[cfg(windows)]
mod windows;

use serde::{Deserialize, Serialize};
use std::sync::{Mutex, atomic::AtomicBool};
use zeroize::Zeroizing;

const MISSING: &str = "Add your OpenAI project key in Settings first.";
const CHANGED: &str = "The OpenAI key changed. Check your connection and try again.";
const INVALID: &str = "Enter the full API key from your OpenAI project.";
const CLOSED: &str = "Couldn’t open the secure key prompt. Reopen Settings to try again.";
const CANCELLED: &str = "Key entry cancelled. Nothing changed.";
type Secret = Zeroizing<String>;

#[derive(Clone, Copy, Serialize)]
#[serde(rename_all = "camelCase")]
enum KeyState {
    Missing,
    Saved,
    Ready,
}

#[derive(Clone, Copy, Serialize)]
pub struct Status {
    state: KeyState,
    revision: u32,
}

#[derive(Default)]
struct Vault {
    key: Option<Secret>,
    revision: u32,
}

#[derive(Default)]
pub struct ProviderKeys {
    vault: Mutex<Vault>,
    editing: AtomicBool,
    prompt: Mutex<()>,
}

#[tauri::command]
pub async fn provider_status<R: tauri::Runtime>(
    app: tauri::AppHandle<R>,
    provider: Provider,
) -> Result<Status, &'static str> {
    let revision = provider.credentials(&app)?.lock()?.revision;
    Edit::Inspect.run(&app, provider, revision).await
}

#[tauri::command]
pub async fn save_onboarding_key<R: tauri::Runtime>(
    app: tauri::AppHandle<R>,
    revision: u32,
    key: String,
) -> Result<Status, &'static str> {
    // Move the inline field into zeroizing storage before any fallible work.
    let secret = Secret::new(key);
    let provider = Provider::Openai;
    let _edit = provider.credentials(&app)?.start_edit(revision)?;
    if crate::onboarding::onboarding_complete(app.clone()) {
        return Err("Restart Lisani to continue.");
    }
    Edit::Save {
        secret,
        replacing: false,
    }
    .run(&app, provider, revision)
    .await
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum KeyAction {
    Add,
    Replace,
    Restore,
}

#[tauri::command]
pub async fn set_provider_key(
    app: tauri::AppHandle,
    provider: Provider,
    action: KeyAction,
    revision: u32,
) -> Result<Option<Status>, &'static str> {
    let credentials = provider.credentials(&app)?;
    let _edit = credentials.start_edit(revision)?;
    if matches!(action, KeyAction::Restore) {
        return Edit::Restore.run(&app, provider, revision).await.map(Some);
    }
    let replacing = matches!(action, KeyAction::Replace);
    let (sender, mut receiver) = tauri::async_runtime::channel(1);
    let handle = app.clone();
    app.run_on_main_thread(move || {
        if !sender.is_closed() {
            let _ = sender.try_send(provider.prompt(&handle, replacing, revision));
        }
    })
    .map_err(|_| CLOSED)?;
    let secret = match receiver.recv().await.ok_or(CLOSED)? {
        Err(CANCELLED) => return Ok(None),
        result => result?,
    };
    Edit::Save { secret, replacing }
        .run(&app, provider, revision)
        .await
        .map(Some)
}

#[tauri::command]
pub async fn remove_provider_key<R: tauri::Runtime>(
    app: tauri::AppHandle<R>,
    provider: Provider,
    revision: u32,
    confirmed: bool,
) -> Result<Status, &'static str> {
    if !confirmed {
        return Err("Confirm removal first.");
    }
    let credentials = provider.credentials(&app)?;
    let _edit = credentials.start_edit(revision)?;
    Edit::Delete.run(&app, provider, revision).await
}
