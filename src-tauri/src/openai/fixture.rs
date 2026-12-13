use super::{Provider, Secret, credentials::Store};
use std::sync::Mutex;
use zeroize::Zeroizing;

#[derive(Default)]
pub struct Fixture {
    openai: Mutex<Option<Secret>>,
    gemini: Mutex<Option<Secret>>,
    openrouter: Mutex<Option<Secret>>,
}

impl Fixture {
    pub(super) fn entry(&self, provider: Provider) -> &impl Store {
        match provider {
            Provider::Openai => &self.openai,
            Provider::Gemini => &self.gemini,
            Provider::Openrouter => &self.openrouter,
        }
    }

    pub(super) fn key(provider: Provider) -> Secret {
        let prefix = match provider {
            Provider::Openai => "sk-proj-",
            Provider::Gemini => "AQ.",
            Provider::Openrouter => "sk-or-v1-",
        };
        Secret::new(format!("{prefix}{}", "fiction".repeat(3)))
    }
}

impl Store for Mutex<Option<Secret>> {
    fn exists(&self) -> Result<bool, &'static str> {
        Ok(self.lock().unwrap().is_some())
    }

    fn save(&self, key: &str) -> Result<(), &'static str> {
        *self.lock().unwrap() = Some(Secret::new(key.to_owned()));
        Ok(())
    }

    fn read(&self) -> Result<Zeroizing<Vec<u8>>, &'static str> {
        self.lock()
            .unwrap()
            .as_ref()
            .map(|key| Zeroizing::new(key.as_bytes().to_vec()))
            .ok_or("No test key.")
    }

    fn remove(&self) -> Result<(), &'static str> {
        self.lock().unwrap().take();
        Ok(())
    }
}
