#[cfg(target_os = "linux")]
use super::linux as platform;
#[cfg(target_os = "macos")]
use super::macos as platform;
#[cfg(windows)]
use super::windows as platform;
use super::{BUSY, CHANGED, CLOSED, Credentials, INVALID, MISSING, Secret, Status, Storage};
use regex::Regex;
use serde::Deserialize;
use std::sync::{LazyLock, Mutex, atomic::Ordering};
use tauri::{AppHandle, Manager, Runtime};

#[cfg(test)]
mod tests;

#[derive(Clone, Copy, Default, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum Provider {
    #[default]
    Openai,
    Gemini,
    Openrouter,
}

pub struct ProviderKeys {
    gemini: Credentials,
    openrouter: Credentials,
    prompt: Mutex<()>,
}

impl Default for ProviderKeys {
    fn default() -> Self {
        Self {
            gemini: Credentials {
                provider: Provider::Gemini,
                ..Credentials::default()
            },
            openrouter: Credentials {
                provider: Provider::Openrouter,
                ..Credentials::default()
            },
            prompt: Mutex::new(()),
        }
    }
}

impl Provider {
    pub(super) fn name(self) -> &'static str {
        match self {
            Self::Openai => "OpenAI",
            Self::Gemini => "Gemini",
            Self::Openrouter => "OpenRouter",
        }
    }

    pub(super) fn service(self) -> &'static str {
        match self {
            Self::Openai => "app.lisani.desktop.openai",
            Self::Gemini => "app.lisani.desktop.gemini",
            Self::Openrouter => "app.lisani.desktop.openrouter",
        }
    }

    #[cfg(not(windows))]
    pub(super) fn account(self) -> &'static str {
        match self {
            Self::Openai => "OpenAI project key",
            Self::Gemini => "Gemini API key",
            Self::Openrouter => "OpenRouter API key",
        }
    }

    pub(super) fn invalid(self) -> &'static str {
        match self {
            Self::Openai => INVALID,
            Self::Gemini => {
                "Enter a Gemini API key from Google AI Studio starting with AQ. or AIza."
            }
            Self::Openrouter => "Enter an OpenRouter API key starting with sk-or-v1-.",
        }
    }

    pub(super) fn changed(self) -> &'static str {
        match self {
            Self::Openai => CHANGED,
            _ => "The provider key changed. Check your connection and try again.",
        }
    }

    pub(super) fn missing(self) -> &'static str {
        match self {
            Self::Openai => MISSING,
            Self::Gemini => "Add your Gemini API key first.",
            Self::Openrouter => "Add your OpenRouter API key first.",
        }
    }

    pub(super) fn credentials<R: Runtime>(
        self,
        app: &AppHandle<R>,
    ) -> Result<&Credentials, &'static str> {
        const UNAVAILABLE: &str = "Restart Lisani to use provider keys.";
        let keys = || {
            app.try_state::<ProviderKeys>()
                .map(|state| state.inner())
                .ok_or(UNAVAILABLE)
        };
        Ok(match self {
            Self::Openai => app.try_state::<Credentials>().ok_or(UNAVAILABLE)?.inner(),
            Self::Gemini => &keys()?.gemini,
            Self::Openrouter => &keys()?.openrouter,
        })
    }

    pub(super) fn unload<R: Runtime>(self, app: &AppHandle<R>) -> Result<Status, &'static str> {
        let credentials = self.credentials(app)?;
        let status = credentials.replace(Storage::None, None)?;
        #[cfg(not(windows))]
        if credentials.editing.load(Ordering::Acquire) {
            platform::cancel_prompt(app, self, status.revision.wrapping_sub(1));
        }
        Ok(status)
    }

    pub(super) fn prompt(
        self,
        app: &AppHandle,
        save: bool,
        revision: u32,
    ) -> Result<Secret, &'static str> {
        let keys = app.try_state::<ProviderKeys>().ok_or(CLOSED)?;
        let _prompt = keys
            .prompt
            .try_lock()
            .map_err(|_| "Finish entering the current key first.")?;
        if self.credentials(app)?.lock()?.status.revision != revision {
            return Err(self.changed());
        }
        #[cfg(not(target_os = "macos"))]
        let window = app.get_webview_window("main").ok_or(CLOSED)?;
        #[cfg(target_os = "macos")]
        let result = platform::prompt(self, save, revision);
        #[cfg(target_os = "linux")]
        let result = platform::prompt(&window, self, save, revision);
        #[cfg(windows)]
        let result = platform::prompt(&window, self, save);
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
    for provider in [Provider::Openai, Provider::Gemini, Provider::Openrouter] {
        let _ = provider.unload(app);
    }
}

pub fn conversation_key<R: Runtime>(
    app: &AppHandle<R>,
    provider: Provider,
    revision: u32,
    confirmed: bool,
) -> Result<Secret, &'static str> {
    if !confirmed {
        return Err("Confirm the provider before starting a conversation.");
    }
    let credentials = provider.credentials(app)?;
    let vault = credentials.lock()?;
    let key = credentials.active_key(&vault, revision)?;
    if credentials.busy.load(Ordering::Acquire) {
        return Err(BUSY);
    }
    Ok(key.clone())
}

pub fn check_conversation_key<R: Runtime>(
    app: &AppHandle<R>,
    provider: Provider,
    revision: u32,
) -> Result<(), &'static str> {
    let credentials = provider.credentials(app)?;
    let vault = credentials.lock()?;
    credentials.active_key(&vault, revision).map(|_| ())
}
