use super::{BUSY, CHANGED, Credentials, INVALID, MISSING, Secret, Status, Storage, Vault};
use std::sync::{
    MutexGuard,
    atomic::{AtomicBool, Ordering},
};
use tauri::Manager;
use zeroize::Zeroizing;

#[cfg(test)]
mod tests;

pub(super) struct SystemStore;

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
        revision: u32,
    ) -> Result<Status, &'static str> {
        let handle = app.clone();
        // The OS may wait for an unlock dialog. Keep the event loop and session lock free.
        tauri::async_runtime::spawn_blocking(move || {
            self.apply(&handle.state::<Credentials>(), revision, &SystemStore)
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
            return Err(CHANGED);
        }
        let (storage, secret) = match self {
            Self::Session(input) => (Storage::Session, validate(input)?),
            Self::Save(input) => {
                let key = validate(input)?;
                store.save(&key)?;
                (Storage::Keychain, key)
            }
            Self::Restore => {
                let bytes = store.read()?;
                let text = std::str::from_utf8(&bytes).map_err(|_| INVALID)?;
                (Storage::Keychain, validate(Secret::new(text.to_owned()))?)
            }
            Self::Delete => {
                store.remove()?;
                return state.replace(Storage::None, None);
            }
        };
        state.finish_edit(revision, storage, secret)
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
            .map_err(|_| "Restart Lisani to use OpenAI.")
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
        secret: Secret,
    ) -> Result<Status, &'static str> {
        let mut vault = self.lock()?;
        if vault.status.revision != revision {
            return Err(CHANGED);
        }
        Ok(vault.update(storage, Some(secret)))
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
        if vault.status.revision != revision {
            return Err(CHANGED);
        }
        let secret = vault.key.as_ref().ok_or(MISSING)?;
        if self.editing.load(Ordering::Acquire) {
            return Err("Finish changing your OpenAI key first.");
        }
        if self.busy.swap(true, Ordering::AcqRel) {
            return Err(BUSY);
        }
        Ok((secret.clone(), Guard(&self.busy)))
    }
}

pub(super) fn validate(secret: Secret) -> Result<Secret, &'static str> {
    if !secret.starts_with("sk-")
        || secret.starts_with("sk-admin-")
        || !(12..=512).contains(&secret.len())
        || !secret
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'_' | b'-'))
    {
        return Err(INVALID);
    }
    Ok(secret)
}
