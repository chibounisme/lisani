use super::{Secret, credentials::Store};
use std::sync::Mutex;
use zeroize::Zeroizing;

#[derive(Default)]
pub struct Fixture(Mutex<Option<Secret>>);

impl Fixture {
    pub(super) fn key() -> Secret {
        Secret::new(format!("sk-proj-{}", "fiction".repeat(3)))
    }
}

impl Store for Fixture {
    fn exists(&self) -> Result<bool, &'static str> {
        Ok(self.0.lock().unwrap().is_some())
    }

    fn save(&self, key: &str) -> Result<(), &'static str> {
        *self.0.lock().unwrap() = Some(Secret::new(key.to_owned()));
        Ok(())
    }

    fn read(&self) -> Result<Zeroizing<Vec<u8>>, &'static str> {
        self.0
            .lock()
            .unwrap()
            .as_ref()
            .map(|key| Zeroizing::new(key.as_bytes().to_vec()))
            .ok_or("No test key.")
    }

    fn remove(&self) -> Result<(), &'static str> {
        self.0.lock().unwrap().take();
        Ok(())
    }
}
