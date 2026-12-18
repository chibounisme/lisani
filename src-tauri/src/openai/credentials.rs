use super::{CHANGED, INVALID, KeyState, MISSING, Provider, ProviderKeys, Secret, Status, Vault};
use std::sync::{
    MutexGuard,
    atomic::{AtomicBool, Ordering},
};
use zeroize::Zeroizing;

#[cfg(test)]
mod tests;

pub(super) struct SystemStore;

pub(super) const CHECK_FAILED: &str = "Couldn’t check for a saved key. Try again.";
pub(super) const READ_FAILED: &str = "Couldn’t access your saved key. Allow access and try again.";
pub(super) const SAVE_FAILED: &str = "Couldn’t save your key on this device. Try again.";
pub(super) const REMOVE_FAILED: &str = "Couldn’t remove your key from this device. Try again.";

pub(super) trait Store {
    fn exists(&self) -> Result<bool, &'static str>;
    fn save(&self, key: &str) -> Result<(), &'static str>;
    fn replace(&self, key: &str) -> Result<(), &'static str> {
        self.save(key)
    }
    fn read(&self) -> Result<Zeroizing<Vec<u8>>, &'static str>;
    fn remove(&self) -> Result<(), &'static str>;
}

pub(super) enum Edit {
    Inspect,
    Save { secret: Secret, replacing: bool },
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
            let state = provider.credentials(&handle)?;
            #[cfg(any(test, feature = "smoke"))]
            if let Some(fixture) = tauri::Manager::try_state::<super::Fixture>(&handle) {
                return self.apply(state, revision, fixture.inner());
            }
            self.apply(state, revision, &SystemStore)
        })
        .await
        .map_err(|_| "Couldn’t complete the key change. Check your saved key.")?
    }

    fn apply(
        self,
        state: &ProviderKeys,
        revision: u32,
        store: &impl Store,
    ) -> Result<Status, &'static str> {
        let active = state.at(revision)?.key.is_some();
        let secret = match self {
            Self::Inspect => {
                let saved = active || store.exists()?;
                let current = state.at(revision)?;
                return Ok(current.status(saved));
            }
            Self::Save { secret, replacing } => {
                validate_key(&secret)?;
                if replacing {
                    store.replace(&secret)?;
                } else {
                    if active || store.exists()? {
                        return Err("A key is already saved. Open Saved keys to replace it.");
                    }
                    drop(state.at(revision)?);
                    store.save(&secret)?;
                }
                Some(secret)
            }
            Self::Restore => {
                let bytes = store.read()?;
                let text = std::str::from_utf8(&bytes).map_err(|_| INVALID)?;
                validate_key(text)?;
                Some(Secret::new(text.to_owned()))
            }
            Self::Delete => {
                store.remove()?;
                None
            }
        };
        state.finish_edit(revision, secret)
    }
}

pub(super) struct Guard<'a>(&'a AtomicBool);

impl Drop for Guard<'_> {
    fn drop(&mut self) {
        self.0.store(false, Ordering::Release);
    }
}

impl Vault {
    fn status(&self, saved: bool) -> Status {
        Status {
            state: if self.key.is_some() {
                KeyState::Ready
            } else if saved {
                KeyState::Saved
            } else {
                KeyState::Missing
            },
            revision: self.revision,
        }
    }

    fn update(&mut self, key: Option<Secret>) -> Status {
        self.key = key;
        self.revision = self.revision.wrapping_add(1);
        self.status(false)
    }
}

impl ProviderKeys {
    pub(super) fn lock(&self) -> Result<MutexGuard<'_, Vault>, &'static str> {
        self.vault
            .lock()
            .map_err(|_| "Restart Lisani to use your OpenAI key.")
    }

    fn at(&self, revision: u32) -> Result<MutexGuard<'_, Vault>, &'static str> {
        let vault = self.lock()?;
        if vault.revision != revision {
            return Err(CHANGED);
        }
        Ok(vault)
    }

    pub(super) fn start_edit(&self, revision: u32) -> Result<Guard<'_>, &'static str> {
        let _vault = self.at(revision)?;
        if self.editing.swap(true, Ordering::AcqRel) {
            return Err("Finish entering the current key first.");
        }
        Ok(Guard(&self.editing))
    }

    pub(super) fn finish_edit(
        &self,
        revision: u32,
        secret: Option<Secret>,
    ) -> Result<Status, &'static str> {
        Ok(self.at(revision)?.update(secret))
    }

    pub(super) fn replace(&self, key: Option<Secret>) -> Result<Status, &'static str> {
        Ok(self.lock()?.update(key))
    }

    pub(super) fn active_key<'a>(
        &self,
        vault: &'a Vault,
        revision: u32,
    ) -> Result<&'a Secret, &'static str> {
        if vault.revision != revision {
            return Err(CHANGED);
        }
        let secret = vault.key.as_ref().ok_or(MISSING)?;
        if self.editing.load(Ordering::Acquire) {
            return Err("Finish changing the key first.");
        }
        Ok(secret)
    }
}

pub fn validate_key(secret: &str) -> Result<(), &'static str> {
    let body = secret.strip_prefix("sk-").ok_or(INVALID)?;
    if !(12..=512).contains(&secret.len())
        || body.starts_with("admin-")
        || body.starts_with("or-")
        || !body
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'_' | b'-'))
    {
        return Err(INVALID);
    }
    Ok(())
}
