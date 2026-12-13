mod coaching;
mod credentials;
use credentials::Edit;
#[cfg(any(test, feature = "smoke"))]
mod fixture;
#[cfg(any(test, feature = "smoke"))]
pub use fixture::Fixture;
mod keys;
pub use keys::{
    Provider, ProviderKeys, check_conversation_key, clear, contains_credential, conversation_key,
};
#[cfg(target_os = "linux")]
mod linux;
#[cfg(target_os = "macos")]
mod macos;
mod network;
#[cfg(test)]
mod tests;
#[cfg(windows)]
mod windows;

use crate::{audio::Clip, studio};
use serde::{Deserialize, Serialize};
use std::sync::{
    Mutex,
    atomic::{AtomicBool, Ordering},
};
use tauri::{Manager, State};
use zeroize::Zeroizing;

const MISSING: &str = "Add your OpenAI project key in Settings first.";
const CHANGED: &str = "The OpenAI key changed. Close the preview and check your selection.";
const INVALID: &str = "Enter the full API key from your OpenAI project.";
const BUSY: &str = "Finish the current OpenAI request first.";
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
pub struct Credentials {
    provider: Provider,
    vault: Mutex<Vault>,
    busy: AtomicBool,
    editing: AtomicBool,
    #[cfg(test)]
    mock: tests::Mock,
}

#[tauri::command]
pub async fn provider_status<R: tauri::Runtime>(
    app: tauri::AppHandle<R>,
    provider: Provider,
) -> Result<Status, &'static str> {
    let revision = provider.credentials(&app)?.lock()?.revision;
    Edit::Inspect.run(&app, provider, revision).await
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

#[derive(Clone, Copy, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Purpose {
    Coach,
    Transcribe,
}

impl Purpose {
    fn model(self) -> &'static str {
        match self {
            Self::Coach => "gpt-6-luna",
            Self::Transcribe => "gpt-transcribe",
        }
    }
}

#[tauri::command]
pub async fn check_openai_model(
    credentials: State<'_, Credentials>,
    revision: u32,
    confirmed: bool,
    purpose: Purpose,
) -> Result<(), &'static str> {
    let data = credentials
        .send(revision, confirmed, network::Job::Lookup(purpose))
        .await?;
    if data["id"] != purpose.model() {
        return Err("OpenAI did not confirm that model.");
    }
    Ok(())
}

#[tauri::command]
pub async fn request_coaching<R: tauri::Runtime>(
    app: tauri::AppHandle<R>,
    revision: u32,
    confirmed: bool,
    text: String,
    task: String,
    timing: Option<coaching::Timing>,
    goal: Option<coaching::Goal>,
) -> Result<coaching::Suggestion, &'static str> {
    let studio = app.state::<studio::SharedStudio>();
    let credentials = app.state::<Credentials>();
    let goal = goal.unwrap_or_default();
    let session = {
        let current = studio::lock(&studio)?;
        if !current.in_practice {
            return Err("Choose an answer from this practice.");
        }
        current.session.clone()
    };
    let payload = goal.body(timing.as_ref(), &text, &task)?;
    if let Some(preview) = &timing {
        preview.verify(studio.clone()).await?;
    }
    session.check()?;
    let data = credentials
        .send(revision, confirmed, network::Job::Coach(payload))
        .await?;
    session.check()?;
    if let Some(preview) = &timing {
        preview.check(&studio)?;
    }
    goal.parse(timing.as_ref(), &text, data)
}

pub async fn transcribe(
    credentials: &Credentials,
    revision: u32,
    confirmed: bool,
    clip: &Clip,
    audio: Vec<u8>,
) -> Result<String, &'static str> {
    let check = || {
        if clip.cancelled.load(Ordering::Acquire) {
            return Err("This recording was discarded.");
        }
        Ok(())
    };
    check()?;
    let mut data = credentials
        .send(revision, confirmed, network::Job::Transcribe(audio))
        .await?;
    check()?;
    if let Some(serde_json::Value::String(text)) = data.get_mut("text").map(serde_json::Value::take)
        && !text.trim().is_empty()
        && text.len() <= 64_000
    {
        return Ok(text);
    }
    Err("No usable transcript came back. Keep your wording or enter it yourself.")
}
