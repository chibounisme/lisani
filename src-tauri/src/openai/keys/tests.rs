use super::{Prompt, SERVICE};
use crate::language::Language;
use crate::openai::{
    Edit, Fixture, INVALID, KeyAction, Provider, ProviderKeys, check_conversation_key, clear,
    conversation_key, provider_status, remove_provider_key, save_onboarding_key, validate_key,
};
use serde_json::json;
use tauri::{
    async_runtime::block_on,
    test::{MockRuntime, mock_builder, mock_context, noop_assets},
    utils::config::AppDirectoriesOverride,
};

use Provider::Openai;

fn first_launch(root: &std::path::Path) -> tauri::App<MockRuntime> {
    let mut context = mock_context(noop_assets());
    context.config_mut().app.app_directories_override =
        Some(AppDirectoriesOverride::Root(root.into()));
    mock_builder()
        .manage(ProviderKeys::default())
        .manage(Fixture::default())
        .build(context)
        .unwrap()
}

#[test]
fn inline_setup_adds_once_without_returning_or_replacing_the_key() {
    let root = tempfile::tempdir().unwrap();
    let app = first_launch(root.path());
    let handle = app.handle();
    let add = |revision, key| block_on(save_onboarding_key(handle.clone(), revision, key));
    let other = || format!("{}-other", Fixture::key().as_str());
    let edit = Openai.credentials(handle).unwrap().start_edit(0).unwrap();
    assert!(add(0, other()).is_err());
    drop(edit);
    assert_eq!(add(0, "sk-admin-fiction".into()).err(), Some(INVALID));
    assert!(add(1, other()).is_err());
    let status = add(0, Fixture::key().to_string()).unwrap();
    assert_eq!(json!(status), json!({"revision":1,"state":"ready"}));
    assert!(add(0, other()).is_err());
    assert!(add(1, other()).is_err());
    assert!(conversation_key(handle, 1, true).unwrap() == Fixture::key());
    clear(handle);
    assert!(add(2, other()).is_err());
    block_on(Edit::Restore.run(handle, Openai, 2)).unwrap();
    assert!(conversation_key(handle, 3, true).unwrap() == Fixture::key());
    assert!(!crate::onboarding::onboarding_complete(handle.clone()));
}

#[test]
fn completed_setup_refuses_inline_entry_even_without_a_saved_key() {
    let root = tempfile::tempdir().unwrap();
    let app = first_launch(root.path());
    let handle = app.handle();
    std::fs::write(
        root.path().join("profile.json"),
        r#"{"name":"Kai","gender":"other"}"#,
    )
    .unwrap();
    assert!(crate::onboarding::onboarding_complete(handle.clone()));
    let add = save_onboarding_key(handle.clone(), 0, Fixture::key().to_string());
    assert!(block_on(add).is_err());
    let status = block_on(provider_status(handle.clone(), Openai)).unwrap();
    assert_eq!(json!(status), json!({"revision":0,"state":"missing"}));
}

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
    let add = Prompt::new(Language::En, false);
    let replace = Prompt::new(Language::En, true);
    assert_eq!(add.title, "Add OpenAI API key");
    assert_eq!(replace.title, "Replace OpenAI API key");
    assert!(add.detail.contains("this device"));
    assert!(replace.detail.contains("conversations"));
    let add = Prompt::new(Language::Ar, false);
    let replace = Prompt::new(Language::Ar, true);
    assert!(add.title.starts_with("إضافة"));
    assert!(replace.title.starts_with("استبدال"));
    assert!(add.detail.contains("هذا الجهاز"));
    assert!(replace.detail.contains("للمحادثات"));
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
