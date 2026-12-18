#[cfg(not(target_os = "macos"))]
use super::CLOSED;
#[cfg(target_os = "linux")]
use super::linux as platform;
#[cfg(target_os = "macos")]
use super::macos as platform;
#[cfg(windows)]
use super::windows as platform;
use super::{CHANGED, ProviderKeys, Secret, Status};
use crate::language::Language;
use regex::Regex;
use serde::Deserialize;
use std::sync::LazyLock;
#[cfg(not(windows))]
use std::sync::atomic::Ordering;
use tauri::{AppHandle, Manager, Runtime};

#[cfg(test)]
mod tests;

// Keep the command argument so stale requests cannot operate on the OpenAI key.
#[derive(Clone, Copy, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum Provider {
    Openai,
}

pub(super) const SERVICE: &str = "app.lisani.desktop.openai";
#[cfg(not(windows))]
pub(super) const ACCOUNT: &str = "OpenAI project key";

pub(super) struct Prompt {
    pub title: &'static str,
    pub detail: &'static str,
    #[cfg(not(windows))]
    pub confirm: &'static str,
    #[cfg(not(windows))]
    pub cancel: &'static str,
    #[cfg(target_os = "macos")]
    pub placeholder: &'static str,
    #[cfg(windows)]
    pub instruction: &'static str,
}

impl Prompt {
    fn new(language: Language, replacing: bool) -> Self {
        Self {
            title: if replacing {
                language.text("Replace OpenAI API key", "استبدال مفتاح OpenAI API")
            } else {
                language.text("Add OpenAI API key", "إضافة مفتاح OpenAI API")
            },
            detail: if replacing {
                language.text(
                    "This replaces your saved key for conversations.",
                    "سيحلّ هذا المفتاح محلّ المفتاح المحفوظ للمحادثات.",
                )
            } else {
                language.text(
                    "Lisani saves this key on this device.",
                    "يحفظ لساني هذا المفتاح على هذا الجهاز.",
                )
            },
            #[cfg(not(windows))]
            confirm: if replacing {
                language.text("Replace key", "استبدال المفتاح")
            } else {
                language.text("Save key", "حفظ المفتاح")
            },
            #[cfg(not(windows))]
            cancel: language.text("Cancel", "إلغاء"),
            #[cfg(target_os = "macos")]
            placeholder: language.text(ACCOUNT, "مفتاح مشروع OpenAI"),
            #[cfg(windows)]
            instruction: language.text(
                "Paste your API key in Password.",
                "ألصق مفتاح API في حقل كلمة المرور.",
            ),
        }
    }
}

impl Provider {
    pub(super) fn credentials<R: Runtime>(
        self,
        app: &AppHandle<R>,
    ) -> Result<&ProviderKeys, &'static str> {
        app.try_state::<ProviderKeys>()
            .map(|state| state.inner())
            .ok_or("Restart Lisani to use your OpenAI key.")
    }

    pub(super) fn unload<R: Runtime>(self, app: &AppHandle<R>) -> Result<Status, &'static str> {
        let credentials = self.credentials(app)?;
        let status = credentials.replace(None)?;
        #[cfg(not(windows))]
        if credentials.editing.load(Ordering::Acquire) {
            platform::cancel_prompt(app, status.revision.wrapping_sub(1));
        }
        Ok(status)
    }

    pub(super) fn prompt(
        self,
        app: &AppHandle,
        replacing: bool,
        revision: u32,
    ) -> Result<Secret, &'static str> {
        let keys = self.credentials(app)?;
        let _prompt = keys
            .prompt
            .try_lock()
            .map_err(|_| "Finish entering the current key first.")?;
        if keys.lock()?.revision != revision {
            return Err(CHANGED);
        }
        #[cfg(any(test, feature = "smoke"))]
        if app.try_state::<super::Fixture>().is_some() {
            return Ok(super::Fixture::key());
        }
        #[cfg(not(target_os = "macos"))]
        let window = app.get_webview_window("main").ok_or(CLOSED)?;
        let prompt = Prompt::new(Language::current(app), replacing);
        #[cfg(target_os = "macos")]
        let result = platform::prompt(prompt, revision);
        #[cfg(target_os = "linux")]
        let result = platform::prompt(&window, prompt, revision);
        #[cfg(windows)]
        let result = platform::prompt(&window, prompt);
        result
    }
}

pub fn contains_credential(text: &str) -> bool {
    static CREDENTIAL: LazyLock<Regex> = LazyLock::new(|| {
        Regex::new(r"(?i)(?:\bsk-|sk-(?:proj-|or-v1-|svcacct-|[a-z0-9_-]{16})|bearer\s+|AQ\.|AIza)[a-z0-9_-]{8,}").unwrap()
    });
    CREDENTIAL.is_match(text)
}

pub fn clear<R: Runtime>(app: &AppHandle<R>) {
    let _ = Provider::Openai.unload(app);
}

pub fn conversation_key<R: Runtime>(
    app: &AppHandle<R>,
    revision: u32,
    confirmed: bool,
) -> Result<Secret, &'static str> {
    if !confirmed {
        return Err("Confirm OpenAI before starting a conversation.");
    }
    let credentials = Provider::Openai.credentials(app)?;
    let vault = credentials.lock()?;
    credentials.active_key(&vault, revision).cloned()
}

pub fn check_conversation_key<R: Runtime>(
    app: &AppHandle<R>,
    revision: u32,
) -> Result<(), &'static str> {
    let credentials = Provider::Openai.credentials(app)?;
    let vault = credentials.lock()?;
    credentials.active_key(&vault, revision).map(|_| ())
}
