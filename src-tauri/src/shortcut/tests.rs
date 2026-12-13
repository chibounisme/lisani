use super::*;
use std::cell::RefCell;

const ENABLED: Option<Consent> = Some(Consent {
    insertion: Insertion::Live,
    review: true,
});

#[test]
fn a_disabled_binding_cannot_register_a_key_but_the_menu_can_work_without_one() {
    let mut keys = Keys::default();
    assert!(keys.consent.is_none());
    let key = Key::Space.shortcut().unwrap();
    keys.configure(Key::Space, false, None, |_, _| panic!())
        .unwrap();
    assert!(keys.action(key, true).is_none());
    keys.configure(Key::Off, false, ENABLED, |_, _| panic!())
        .unwrap();
    assert!(keys.registered.is_none());
    assert_eq!(keys.consent, ENABLED);
    keys.configure(Key::Off, false, None, |_, _| panic!())
        .unwrap();
    assert!(keys.consent.is_none());
}

#[test]
fn holds_ignore_repeat_and_unregistered_keys() {
    let a = Key::Space.shortcut().unwrap();
    let b = Key::Letter.shortcut().unwrap();
    let mut keys = Keys::default();
    keys.configure(Key::Space, true, ENABLED, |_, _| Ok(()))
        .unwrap();
    assert_eq!(keys.action(b, true), None);
    assert_eq!(keys.action(a, true), Some("dictate-hold"));
    assert_eq!(keys.action(a, true), None);
    assert_eq!(keys.action(a, false), Some("dictation-release"));
    assert_eq!(keys.action(a, false), None);
    keys.hold = false;
    assert_eq!(keys.action(a, true), Some("dictate"));
    assert_eq!(keys.action(a, false), None);
    assert!(serde_json::from_str::<Key>("\"Cmd+Q\"").is_err());
}

#[test]
fn disabling_a_held_shortcut_unbinds_it_and_requests_one_release() {
    let mut keys = Keys::default();
    let key = Key::Letter.shortcut().unwrap();
    keys.configure(Key::Letter, true, ENABLED, |_, _| Ok(()))
        .unwrap();
    assert_eq!(keys.action(key, true), Some("dictate-hold"));
    assert!(
        !keys
            .configure(Key::Letter, true, ENABLED, |_, _| panic!())
            .unwrap()
    );
    assert_eq!(keys.action(key, true), None);
    assert!(
        keys.configure(Key::Letter, true, None, |old, register| {
            assert_eq!(key, old);
            assert!(!register);
            Ok(())
        })
        .unwrap()
    );
    assert!(keys.consent.is_none() && keys.registered.is_none());
    assert_eq!(keys.action(key, false), None);
    assert_eq!(keys.action(key, true), None);
}

#[test]
fn a_failed_unregister_cannot_keep_dictation_enabled() {
    let mut keys = Keys::default();
    let key = Key::Letter.shortcut().unwrap();
    keys.configure(Key::Letter, true, ENABLED, |_, _| Ok(()))
        .unwrap();
    assert_eq!(keys.action(key, true), Some("dictate-hold"));
    assert!(
        keys.configure(Key::Off, false, None, |_, _| Err(FAILED))
            .unwrap()
    );
    assert!(keys.consent.is_none());
    assert_eq!(keys.action(key, false), None);
    assert_eq!(keys.action(key, true), None);
    keys.configure(Key::Off, false, None, |retry, register| {
        assert_eq!(retry, key);
        assert!(!register);
        Ok(())
    })
    .unwrap();
    assert!(keys.registered.is_none());
}

#[test]
fn changing_a_shortcut_rolls_back_a_conflict_without_changing_consent() {
    let mut keys = Keys::default();
    let old = Key::Letter.shortcut().unwrap();
    let new = Key::Space.shortcut().unwrap();
    keys.configure(Key::Letter, true, ENABLED, |_, _| Ok(()))
        .unwrap();
    let changes = RefCell::new(Vec::new());
    let result = keys.configure(
        Key::Space,
        false,
        Some(Consent::default()),
        |key, register| {
            changes.borrow_mut().push((key, register));
            if key == old { Err(FAILED) } else { Ok(()) }
        },
    );
    assert_eq!(result, Err(FAILED));
    assert_eq!(
        changes.into_inner(),
        [(new, true), (old, false), (new, false)]
    );
    assert_eq!(keys.registered, Some(old));
    assert_eq!(keys.consent, ENABLED);
    assert!(keys.hold);
}
