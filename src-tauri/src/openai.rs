mod coaching;
mod credentials;
use credentials::Edit;
#[cfg(test)]
use credentials::validate;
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
const INVALID: &str = "Enter a personal OpenAI project key starting with sk-.";
const BUSY: &str = "Finish the current OpenAI request first.";
const CLOSED: &str = "Couldn’t open the secure key prompt. Reopen Settings to try again.";
const CANCELLED: &str = "Key entry cancelled. Nothing changed.";
type Secret = Zeroizing<String>;

#[derive(Clone, Copy, Default, Serialize)]
#[serde(rename_all = "camelCase")]
enum Storage {
    #[default]
    None,
    Session,
    Keychain,
}

#[derive(Clone, Copy, Default, Serialize)]
pub struct Status {
    storage: Storage,
    revision: u32,
}

#[derive(Default)]
struct Vault {
    key: Option<Secret>,
    status: Status,
}

#[derive(Default)]
pub struct Credentials {
    vault: Mutex<Vault>,
    busy: AtomicBool,
    editing: AtomicBool,
    #[cfg(test)]
    mock: tests::Mock,
}

pub fn clear<R: tauri::Runtime>(app: &tauri::AppHandle<R>) {
    let _ = unload(app);
}

fn unload<R: tauri::Runtime>(app: &tauri::AppHandle<R>) -> Result<Status, &'static str> {
    let credentials = app.state::<Credentials>();
    let status = credentials.replace(Storage::None, None)?;
    #[cfg(any(target_os = "macos", target_os = "linux"))]
    if credentials.editing.load(Ordering::Acquire) {
        #[cfg(target_os = "macos")]
        macos::cancel_prompt(app, status.revision.wrapping_sub(1));
        #[cfg(target_os = "linux")]
        linux::cancel_prompt(app, status.revision.wrapping_sub(1));
    }
    Ok(status)
}

#[tauri::command]
pub fn openai_status(credentials: State<'_, Credentials>) -> Result<Status, &'static str> {
    Ok(credentials.lock()?.status)
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Source {
    Session,
    Save,
    Keychain,
}

fn prompt(app: &tauri::AppHandle, save: bool, revision: u32) -> Result<Secret, &'static str> {
    let credentials = app.state::<Credentials>();
    if credentials.lock()?.status.revision != revision {
        return Err(CHANGED);
    }
    #[cfg(target_os = "macos")]
    {
        macos::prompt(save, revision)
    }
    #[cfg(not(target_os = "macos"))]
    {
        let window = app.get_webview_window("main").ok_or(CLOSED)?;
        #[cfg(target_os = "linux")]
        let secret = linux::prompt(&window, save, revision)?;
        #[cfg(windows)]
        let secret = windows::prompt(&window, save)?;
        Ok(secret)
    }
}

#[tauri::command]
pub async fn set_openai_key(app: tauri::AppHandle, source: Source) -> Result<Status, &'static str> {
    let credentials = app.state::<Credentials>();
    let (revision, _edit) = credentials.start_edit()?;
    if matches!(source, Source::Keychain) {
        return Edit::Restore.run(&app, revision).await;
    }
    let save = matches!(source, Source::Save);
    let (sender, mut receiver) = tauri::async_runtime::channel(1);
    let handle = app.clone();
    app.run_on_main_thread(move || {
        if !sender.is_closed() {
            let _ = sender.try_send(prompt(&handle, save, revision));
        }
    })
    .map_err(|_| CLOSED)?;
    let secret = receiver.recv().await.ok_or(CLOSED)??;
    let change = if save {
        Edit::Save(secret)
    } else {
        Edit::Session(secret)
    };
    change.run(&app, revision).await
}

#[tauri::command]
pub async fn forget_openai_key<R: tauri::Runtime>(
    app: tauri::AppHandle<R>,
    saved: bool,
) -> Result<Status, &'static str> {
    if !saved {
        return unload(&app);
    }
    let credentials = app.state::<Credentials>();
    let (revision, _edit) = credentials.start_edit()?;
    Edit::Delete.run(&app, revision).await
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
