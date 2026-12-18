use super::{SERVICE, prompt_detail, prompt_title};
use crate::openai::{
    Edit, Fixture, KeyAction, Provider, ProviderKeys, check_conversation_key, clear,
    conversation_key, provider_status, remove_provider_key, validate_key,
};
use serde_json::json;
use tauri::{
    async_runtime::block_on,
    test::{MockRuntime, mock_builder, mock_context, noop_assets},
};

use Provider::Openai;

fn connected() -> tauri::App<MockRuntime> {
    let app = mock_builder()
        .manage(ProviderKeys::default())
        .manage(Fixture::default())
        .build(mock_context(noop_assets()))
        .unwrap();
    block_on(
        Edit::Save {
            secret: Fixture::key(),
            replacing: false,
        }
        .run(app.handle(), Openai, 0),
    )
    .unwrap();
    app
}

#[test]
fn only_openai_can_access_the_original_key_store() {
    assert!(serde_json::from_value::<Provider>(json!("openai")).unwrap() == Openai);
    assert_eq!(SERVICE, "app.lisani.desktop.openai");
    #[cfg(not(windows))]
    assert_eq!(super::ACCOUNT, "OpenAI project key");
    for invalid in [
        "local",
        "OpenAI",
        "openrouter",
        "gemini",
        "openrouter/",
        " gemini",
    ] {
        assert!(serde_json::from_value::<Provider>(json!(invalid)).is_err());
    }
}

#[test]
fn entry_offers_only_add_or_replace_and_never_accepts_a_temporary_key() {
    for action in ["add", "replace", "restore"] {
        assert!(serde_json::from_value::<KeyAction>(json!(action)).is_ok());
    }
    for action in ["session", "keychain", "forget", "remove", "read"] {
        assert!(serde_json::from_value::<KeyAction>(json!(action)).is_err());
    }
    assert_eq!(prompt_title(false), "Add OpenAI API key");
    assert_eq!(prompt_title(true), "Replace OpenAI API key");
    assert!(prompt_detail(false).contains("this device"));
    assert!(prompt_detail(true).contains("conversations"));
}

#[test]
fn only_confirmed_conversations_can_use_the_selected_key() {
    let app = connected();
    let handle = app.handle();
    let status = block_on(provider_status(handle.clone(), Openai)).unwrap();
    assert_eq!(json!(status), json!({"revision":1,"state":"ready"}));
    assert!(conversation_key(handle, 1, false).is_err());
    assert!(conversation_key(handle, 0, true).is_err());
    assert!(conversation_key(handle, 1, true).unwrap() == Fixture::key());
    assert!(check_conversation_key(handle, 1).is_ok());
}

#[test]
fn removing_a_key_requires_current_confirmation_and_invalidates_active_requests() {
    let app = connected();
    let handle = app.handle();
    let remove = |revision, confirmed| {
        block_on(remove_provider_key(
            handle.clone(),
            Openai,
            revision,
            confirmed,
        ))
    };
    assert!(remove(1, false).is_err());
    assert!(remove(0, true).is_err());
    assert!(check_conversation_key(handle, 1).is_ok());
    let forgotten = remove(1, true).unwrap();
    assert_eq!(json!(forgotten), json!({"revision":2,"state":"missing"}));
    for revision in [1, 2] {
        assert!(check_conversation_key(handle, revision).is_err());
        assert!(conversation_key(handle, revision, true).is_err());
    }
    assert_eq!(
        json!(block_on(provider_status(handle.clone(), Openai)).unwrap()),
        json!({"revision":2,"state":"missing"})
    );
}

#[test]
fn cancelling_entry_keeps_the_key_and_reloading_drops_all_late_results() {
    let app = connected();
    let handle = app.handle();
    let credentials = Openai.credentials(handle).unwrap();
    let revision = 1;
    let edit = credentials.start_edit(revision).unwrap();
    assert!(credentials.start_edit(revision).is_err());
    assert!(check_conversation_key(handle, revision).is_err());
    assert!(conversation_key(handle, revision, true).is_err());
    drop(edit);
    assert!(check_conversation_key(handle, revision).is_ok());
    let _edit = credentials.start_edit(revision).unwrap();
    clear(handle);
    assert!(
        credentials
            .finish_edit(revision, Some(Fixture::key()))
            .is_err()
    );
    assert!(check_conversation_key(handle, 1).is_err());
    let status = block_on(provider_status(handle.clone(), Openai)).unwrap();
    assert_eq!(json!(status), json!({"revision":2,"state":"saved"}));
}

#[test]
fn malformed_keys_cannot_reach_a_request() {
    for suffix in [
        " ",
        "\n",
        "\r",
        "\0",
        "💬",
        ":",
        ",",
        ".",
        "/",
        &"x".repeat(513),
    ] {
        let mut invalid = Fixture::key();
        invalid.push_str(suffix);
        assert!(validate_key(&invalid).is_err());
    }
    for invalid in ["sk-admin-fiction", "sk-or-v2-fiction", "AQ.", "sk-or-v1-"] {
        assert!(validate_key(invalid).is_err());
    }
}

#[test]
fn openai_key_length_is_bounded() {
    for size in [0, 1, 8, 510, 1024] {
        assert!(validate_key(&format!("sk-{}", "x".repeat(size))).is_err());
    }
    for size in [9, 509] {
        assert!(validate_key(&format!("sk-{}", "x".repeat(size))).is_ok());
    }
}
