use super::*;
use serde_json::json;
use std::cell::RefCell;

#[derive(Default)]
struct FakeStore<'a> {
    entry: RefCell<Option<Zeroizing<Vec<u8>>>>,
    locked: bool,
    on_read: Option<&'a dyn Fn()>,
    on_remove: Option<&'a dyn Fn()>,
}

impl Store for FakeStore<'_> {
    fn exists(&self) -> Result<bool, &'static str> {
        Ok(self.entry.borrow().is_some())
    }

    fn save(&self, key: &str) -> Result<(), &'static str> {
        if self.locked {
            return Err("locked");
        }
        self.entry
            .replace(Some(Zeroizing::new(key.as_bytes().to_vec())));
        Ok(())
    }

    fn read(&self) -> Result<Zeroizing<Vec<u8>>, &'static str> {
        if self.locked {
            return Err("locked");
        }
        if let Some(callback) = self.on_read {
            callback();
        }
        self.entry.borrow().clone().ok_or(MISSING)
    }

    fn remove(&self) -> Result<(), &'static str> {
        if self.locked {
            return Err("locked");
        }
        if let Some(callback) = self.on_remove {
            callback();
        }
        self.entry.take();
        Ok(())
    }
}

fn key(index: usize) -> Secret {
    Secret::new(format!("sk-{}-{index}", "fiction".repeat(3)))
}

fn active_key(state: &ProviderKeys, revision: u32) -> Result<Secret, &'static str> {
    let vault = state.lock()?;
    state.active_key(&vault, revision).cloned()
}

fn save(secret: Secret) -> Edit {
    Edit::Save {
        secret,
        replacing: false,
    }
}

fn replace(secret: Secret) -> Edit {
    Edit::Save {
        secret,
        replacing: true,
    }
}

#[test]
fn inspection_never_reads_the_secret_or_activates_an_old_key() {
    let store = FakeStore {
        on_read: Some(&|| panic!("read during inspection")),
        ..Default::default()
    };
    let state = ProviderKeys::default();
    let inspect = || json!(Edit::Inspect.apply(&state, 0, &store).unwrap());
    assert_eq!(inspect(), json!({"state":"missing","revision":0}));
    store.save(&key(1)).unwrap();
    assert_eq!(inspect(), json!({"state":"saved","revision":0}));
    assert!(matches!(active_key(&state, 0), Err(MISSING)));
    assert!(save(key(2)).apply(&state, 0, &store).is_err());
    assert!(store.entry.borrow().as_ref().unwrap().as_slice() == key(1).as_bytes());
}

#[test]
fn saved_keys_survive_unloading_and_replacements_invalidate_old_requests() {
    let store = FakeStore::default();
    let state = ProviderKeys::default();
    let status = save(key(1)).apply(&state, 0, &store).unwrap();
    assert_eq!(json!(status), json!({"state": "ready", "revision": 1}));
    assert!(active_key(&state, 1).unwrap() == key(1));
    state.replace(None).unwrap();
    assert!(matches!(active_key(&state, 2), Err(MISSING)));
    let reopened = ProviderKeys::default();
    Edit::Restore.apply(&reopened, 0, &store).unwrap();
    assert!(active_key(&reopened, 1).unwrap() == key(1));
    replace(key(3)).apply(&reopened, 1, &store).unwrap();
    assert!(matches!(active_key(&reopened, 1), Err(CHANGED)));
    assert!(active_key(&reopened, 2).unwrap() == key(3));
    assert!(store.read().unwrap().as_slice() == key(3).as_bytes());
    let status = Edit::Delete.apply(&reopened, 2, &store).unwrap();
    assert_eq!(json!(status), json!({"state": "missing", "revision": 3}));
    assert!(matches!(
        Edit::Restore.apply(&reopened, 3, &store),
        Err(MISSING)
    ));
    assert!(matches!(active_key(&reopened, 3), Err(MISSING)));
}

#[test]
fn a_locked_store_never_activates_unsaved_input_or_changes_an_existing_key() {
    let mut store = FakeStore {
        locked: true,
        ..Default::default()
    };
    let state = ProviderKeys::default();
    assert!(matches!(
        save(key(2)).apply(&state, 0, &store),
        Err("locked")
    ));
    assert!(matches!(active_key(&state, 0), Err(MISSING)));
    store.locked = false;
    save(key(1)).apply(&state, 0, &store).unwrap();
    store.locked = true;
    for edit in [replace(key(2)), Edit::Restore, Edit::Delete] {
        assert!(matches!(edit.apply(&state, 1, &store), Err("locked")));
        assert!(active_key(&state, 1).unwrap() == key(1));
        assert!(store.entry.borrow().as_ref().unwrap().as_slice() == key(1).as_bytes());
    }
}

#[test]
fn malformed_entries_cannot_activate_or_overwrite_a_saved_key() {
    let store = FakeStore::default();
    let state = ProviderKeys::default();
    let empty = save(Secret::new(String::new()));
    assert!(matches!(empty.apply(&state, 0, &store), Err(INVALID)));
    assert!(store.entry.borrow().is_none());
    for bytes in [vec![255], b"sk-admin-fiction".to_vec()] {
        store.entry.replace(Some(Zeroizing::new(bytes)));
        assert!(matches!(
            Edit::Restore.apply(&state, 0, &store),
            Err(INVALID)
        ));
        assert!(matches!(active_key(&state, 0), Err(MISSING)));
    }
}

#[test]
fn unloading_during_an_unlock_prompt_discards_the_result() {
    let state = ProviderKeys::default();
    let unload = || {
        state.replace(None).unwrap();
    };
    let store = FakeStore {
        on_read: Some(&unload),
        ..Default::default()
    };
    store.save(&key(1)).unwrap();
    assert!(matches!(
        Edit::Restore.apply(&state, 0, &store),
        Err(CHANGED)
    ));
    assert!(matches!(
        save(key(2)).apply(&state, 0, &store),
        Err(CHANGED)
    ));
    assert!(matches!(
        Edit::Delete.apply(&state, 0, &store),
        Err(CHANGED)
    ));
    assert!(store.entry.borrow().as_ref().unwrap().as_slice() == key(1).as_bytes());
    assert!(matches!(active_key(&state, 1), Err(MISSING)));
}

#[test]
fn finishing_a_slow_deletion_cannot_clear_a_newer_session() {
    let state = ProviderKeys::default();
    let reconnect = || {
        state.replace(Some(key(2))).unwrap();
    };
    let store = FakeStore {
        on_remove: Some(&reconnect),
        ..Default::default()
    };
    save(key(1)).apply(&state, 0, &store).unwrap();
    assert!(matches!(
        Edit::Delete.apply(&state, 1, &store),
        Err(CHANGED)
    ));
    assert!(active_key(&state, 2).unwrap() == key(2));
}

#[test]
fn keys_from_another_provider_cannot_be_saved_restored_or_activated() {
    let state = ProviderKeys::default();
    let store = FakeStore::default();
    let active = key(1);
    save(active.clone()).apply(&state, 0, &store).unwrap();
    for prefix in ["AQ.", "AIza", "sk-or-v1-"] {
        let foreign = Secret::new(format!("{prefix}{}", "fiction".repeat(3)));
        assert!(crate::openai::contains_credential(&foreign));
        for edit in [save(foreign.clone()), replace(foreign.clone())] {
            assert!(matches!(edit.apply(&state, 1, &store), Err(INVALID)));
            assert!(store.read().unwrap().as_slice() == active.as_bytes());
        }
        let other = FakeStore::default();
        other.save(&foreign).unwrap();
        assert!(matches!(
            Edit::Restore.apply(&state, 1, &other),
            Err(INVALID)
        ));
        assert!(active_key(&state, 1).unwrap() == active);
    }
}
