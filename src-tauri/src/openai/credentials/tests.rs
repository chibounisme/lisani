use super::*;
use serde_json::json;
use std::cell::RefCell;

#[derive(Default)]
struct FakeStore<'a> {
    entry: RefCell<Option<Zeroizing<Vec<u8>>>>,
    locked: bool,
    on_read: Option<&'a dyn Fn()>,
}

impl Store for FakeStore<'_> {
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
        self.entry.take();
        Ok(())
    }
}

fn key(index: usize) -> Secret {
    Secret::new(format!("sk-{}-{index}", "fiction".repeat(3)))
}

#[test]
fn saved_keys_survive_unloading_and_session_only_replacements() {
    let store = FakeStore::default();
    let state = Credentials::default();
    let status = Edit::Save(key(1)).apply(&state, 0, &store).unwrap();
    assert_eq!(json!(status), json!({"storage": "keychain", "revision": 1}));
    let status = Edit::Session(key(2)).apply(&state, 1, &store).unwrap();
    assert_eq!(json!(status), json!({"storage": "session", "revision": 2}));
    assert!(state.approve(2, true).unwrap().0 == key(2));
    assert!(matches!(state.approve(1, true), Err(CHANGED)));
    state.replace(Storage::None, None).unwrap();
    assert!(matches!(state.approve(3, true), Err(MISSING)));
    let reopened = Credentials::default();
    Edit::Restore.apply(&reopened, 0, &store).unwrap();
    assert!(reopened.approve(1, true).unwrap().0 == key(1));
    Edit::Save(key(3)).apply(&reopened, 1, &store).unwrap();
    assert!(reopened.approve(2, true).unwrap().0 == key(3));
    assert!(store.read().unwrap().as_slice() == key(3).as_bytes());
    let status = Edit::Delete.apply(&reopened, 2, &store).unwrap();
    assert_eq!(json!(status), json!({"storage": "none", "revision": 3}));
    assert!(matches!(
        Edit::Restore.apply(&reopened, 3, &store),
        Err(MISSING)
    ));
    assert!(matches!(reopened.approve(3, true), Err(MISSING)));
}

#[test]
fn a_locked_store_preserves_the_active_key_and_allows_memory_only_entry() {
    let store = FakeStore {
        locked: true,
        ..Default::default()
    };
    let state = Credentials::default();
    Edit::Session(key(1)).apply(&state, 0, &store).unwrap();
    for edit in [Edit::Save(key(2)), Edit::Restore, Edit::Delete] {
        assert!(matches!(edit.apply(&state, 1, &store), Err("locked")));
        assert!(state.approve(1, true).unwrap().0 == key(1));
    }
}

#[test]
fn malformed_entries_cannot_activate_or_overwrite_a_saved_key() {
    let store = FakeStore::default();
    let state = Credentials::default();
    let empty = Edit::Save(Secret::new(String::new()));
    assert!(matches!(empty.apply(&state, 0, &store), Err(INVALID)));
    assert!(store.entry.borrow().is_none());
    for bytes in [vec![255], b"sk-admin-fiction".to_vec()] {
        store.entry.replace(Some(Zeroizing::new(bytes)));
        assert!(matches!(
            Edit::Restore.apply(&state, 0, &store),
            Err(INVALID)
        ));
        assert!(matches!(state.approve(0, true), Err(MISSING)));
    }
}

#[test]
fn unloading_during_an_unlock_prompt_discards_the_result() {
    let state = Credentials::default();
    let unload = || {
        state.replace(Storage::None, None).unwrap();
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
        Edit::Save(key(2)).apply(&state, 0, &store),
        Err(CHANGED)
    ));
    assert!(matches!(
        Edit::Delete.apply(&state, 0, &store),
        Err(CHANGED)
    ));
    assert!(store.entry.borrow().as_ref().unwrap().as_slice() == key(1).as_bytes());
    assert!(matches!(state.approve(1, true), Err(MISSING)));
}
