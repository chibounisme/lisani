use super::{BUSY, Credentials, Provider, Secret, Status, Storage, Vault};
#[cfg(test)]
use super::{CHANGED, INVALID, MISSING};
use std::sync::{
    MutexGuard,
    atomic::{AtomicBool, Ordering},
};
use zeroize::Zeroizing;

#[cfg(test)]
mod tests;

pub(super) struct SystemStore {
    pub(super) provider: Provider,
}

pub(super) trait Store {
    fn save(&self, key: &str) -> Result<(), &'static str>;
    fn read(&self) -> Result<Zeroizing<Vec<u8>>, &'static str>;
    fn remove(&self) -> Result<(), &'static str>;
}

pub(super) enum Edit {
    Session(Secret),
    Save(Secret),
    Restore,
    Delete,
}

impl Edit {
    pub(super) async fn run<R: tauri::Runtime>(
        self,
        app: &tauri::AppHandle<R>,
        provider: Provider,
        revision: u32,
    ) -> Result<Status, &'static str> {
        let handle = app.clone();
        // The OS may wait for an unlock dialog. Keep the event loop and session lock free.
        tauri::async_runtime::spawn_blocking(move || {
            self.apply(
                provider.credentials(&handle)?,
                revision,
                &SystemStore { provider },
            )
        })
        .await
        .map_err(|_| "Couldn’t complete the key change. Check your saved key.")?
    }

    fn apply(
        self,
        state: &Credentials,
        revision: u32,
        store: &impl Store,
    ) -> Result<Status, &'static str> {
        if state.lock()?.status.revision != revision {
            return Err(state.provider.changed());
        }
        let save = matches!(self, Self::Save(_));
        let (storage, secret) = match self {
            Self::Session(input) => (Storage::Session, input),
            Self::Save(input) => (Storage::Keychain, input),
            Self::Restore => {
                let bytes = store.read()?;
                let text = std::str::from_utf8(&bytes).map_err(|_| state.provider.invalid())?;
                (Storage::Keychain, Secret::new(text.to_owned()))
            }
            Self::Delete => {
                store.remove()?;
                return state.finish_edit(revision, Storage::None, None);
            }
        };
        state.provider.validate(&secret)?;
        if save {
            store.save(&secret)?;
        }
        state.finish_edit(revision, storage, Some(secret))
    }
}

pub(super) struct Guard<'a>(&'a AtomicBool);

impl Drop for Guard<'_> {
    fn drop(&mut self) {
        self.0.store(false, Ordering::Release);
    }
}

impl Vault {
    fn update(&mut self, storage: Storage, key: Option<Secret>) -> Status {
        self.key = key;
        self.status.storage = storage;
        self.status.revision = self.status.revision.wrapping_add(1);
        self.status
    }
}

impl Credentials {
    pub(super) fn lock(&self) -> Result<MutexGuard<'_, Vault>, &'static str> {
        self.vault
            .lock()
            .map_err(|_| "Restart Lisani to use provider keys.")
    }

    pub(super) fn start_edit(&self) -> Result<(u32, Guard<'_>), &'static str> {
        let vault = self.lock()?;
        if self.editing.swap(true, Ordering::AcqRel) {
            return Err("Finish entering the current key first.");
        }
        Ok((vault.status.revision, Guard(&self.editing)))
    }

    pub(super) fn finish_edit(
        &self,
        revision: u32,
        storage: Storage,
        secret: Option<Secret>,
    ) -> Result<Status, &'static str> {
        let mut vault = self.lock()?;
        if vault.status.revision != revision {
            return Err(self.provider.changed());
        }
        Ok(vault.update(storage, secret))
    }

    pub(super) fn replace(
        &self,
        storage: Storage,
        key: Option<Secret>,
    ) -> Result<Status, &'static str> {
        Ok(self.lock()?.update(storage, key))
    }

    pub(super) fn approve(
        &self,
        revision: u32,
        confirmed: bool,
    ) -> Result<(Secret, Guard<'_>), &'static str> {
        if !confirmed {
            return Err("Preview and confirm before sending to OpenAI.");
        }
        let vault = self.lock()?;
        let secret = self.active_key(&vault, revision)?;
        if self.busy.swap(true, Ordering::AcqRel) {
            return Err(BUSY);
        }
        Ok((secret.clone(), Guard(&self.busy)))
    }

    pub(super) fn active_key<'a>(
        &self,
        vault: &'a Vault,
        revision: u32,
    ) -> Result<&'a Secret, &'static str> {
        if vault.status.revision != revision {
            return Err(self.provider.changed());
        }
        let secret = vault.key.as_ref().ok_or(self.provider.missing())?;
        if self.editing.load(Ordering::Acquire) {
            return Err("Finish changing the key first.");
        }
        Ok(secret)
    }
}

impl Provider {
    pub fn validate(self, secret: &str) -> Result<(), &'static str> {
        let body = match self {
            Self::Openai if !secret.starts_with("sk-admin-") && !secret.starts_with("sk-or-") => {
                secret.strip_prefix("sk-")
            }
            Self::Gemini => secret
                .strip_prefix("AQ.")
                .or_else(|| secret.strip_prefix("AIza")),
            Self::Openrouter => secret.strip_prefix("sk-or-v1-"),
            _ => None,
        }
        .ok_or(self.invalid())?;
        if !(12..=512).contains(&secret.len())
            || body.len() < 8
            || !body
                .bytes()
                .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'_' | b'-'))
        {
            return Err(self.invalid());
        }
        Ok(())
    }
}
