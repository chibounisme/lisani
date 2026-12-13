use crate::openai::{
    Credentials, Edit, Fixture, KeyAction, Provider, ProviderKeys, check_conversation_key, clear,
    conversation_key, provider_status, remove_provider_key,
};
use serde_json::json;
use tauri::{
    Manager,
    async_runtime::block_on,
    test::{MockRuntime, mock_builder, mock_context, noop_assets},
};

const PROVIDERS: [Provider; 3] = [Provider::Openai, Provider::Gemini, Provider::Openrouter];

fn connected() -> tauri::App<MockRuntime> {
    let app = mock_builder()
        .manage(Credentials::default())
        .manage(ProviderKeys::default())
        .manage(Fixture::default())
        .build(mock_context(noop_assets()))
        .unwrap();
    for provider in PROVIDERS {
        block_on(
            Edit::Save {
                secret: Fixture::key(provider),
                replacing: false,
            }
            .run(app.handle(), provider, 0),
        )
        .unwrap();
    }
    app
}

#[test]
fn provider_ids_are_closed_and_keep_the_original_openai_store() {
    for (provider, id) in PROVIDERS
        .into_iter()
        .zip(["openai", "gemini", "openrouter"])
    {
        assert!(serde_json::from_value::<Provider>(json!(id)).unwrap() == provider);
        assert_eq!(provider.service(), format!("app.lisani.desktop.{id}"));
        #[cfg(not(windows))]
        assert!(provider.account().contains(provider.name()));
    }
    #[cfg(not(windows))]
    assert_eq!(Provider::Openai.account(), "OpenAI project key");
    for invalid in ["local", "OpenAI", "openrouter/", " gemini"] {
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
    for provider in PROVIDERS {
        assert!(provider.prompt_title(false).starts_with("Add "));
        assert!(provider.prompt_title(true).starts_with("Replace "));
        assert!(provider.prompt_detail(false).contains("this device"));
    }
    assert!(
        Provider::Openai
            .prompt_detail(true)
            .contains("coaching and transcription")
    );
}

#[test]
fn only_confirmed_conversations_can_use_the_selected_key() {
    let app = connected();
    let handle = app.handle();
    for provider in PROVIDERS {
        let status = block_on(provider_status(handle.clone(), provider)).unwrap();
        assert_eq!(json!(status), json!({"revision":1,"state":"ready"}));
        assert!(conversation_key(handle, provider, 1, false).is_err());
        assert!(conversation_key(handle, provider, 0, true).is_err());
        assert!(conversation_key(handle, provider, 1, true).unwrap() == Fixture::key(provider));
        assert!(check_conversation_key(handle, provider, 1).is_ok());
    }
    let openai = app.state::<Credentials>();
    let (secret, _busy) = openai.approve(1, true).unwrap();
    assert!(secret == Fixture::key(Provider::Openai));
    assert!(conversation_key(handle, Provider::Openai, 1, true).is_err());
    assert!(conversation_key(handle, Provider::Gemini, 1, true).is_ok());
}

#[test]
fn removing_a_key_requires_current_confirmation_and_only_invalidates_its_provider() {
    let app = connected();
    let handle = app.handle();
    let remove = |revision, confirmed| {
        block_on(remove_provider_key(
            handle.clone(),
            Provider::Gemini,
            revision,
            confirmed,
        ))
    };
    assert!(remove(1, false).is_err());
    assert!(remove(0, true).is_err());
    assert!(check_conversation_key(handle, Provider::Gemini, 1).is_ok());
    let forgotten = remove(1, true).unwrap();
    assert_eq!(json!(forgotten), json!({"revision":2,"state":"missing"}));
    for revision in [1, 2] {
        assert!(check_conversation_key(handle, Provider::Gemini, revision).is_err());
        assert!(conversation_key(handle, Provider::Gemini, revision, true).is_err());
    }
    assert!(check_conversation_key(handle, Provider::Openai, 1).is_ok());
    block_on(remove_provider_key(
        handle.clone(),
        Provider::Openai,
        1,
        true,
    ))
    .unwrap();
    assert!(check_conversation_key(handle, Provider::Openai, 1).is_err());
    assert!(check_conversation_key(handle, Provider::Openrouter, 1).is_ok());
    assert_eq!(
        json!(block_on(provider_status(handle.clone(), Provider::Openai)).unwrap()),
        json!({"revision":2,"state":"missing"})
    );
}

#[test]
fn cancelling_entry_keeps_the_key_and_reloading_drops_all_late_results() {
    let app = connected();
    let handle = app.handle();
    let provider = Provider::Openrouter;
    let credentials = provider.credentials(handle).unwrap();
    let revision = 1;
    let edit = credentials.start_edit(revision).unwrap();
    assert!(check_conversation_key(handle, provider, revision).is_err());
    assert!(conversation_key(handle, provider, revision, true).is_err());
    drop(edit);
    assert!(check_conversation_key(handle, provider, revision).is_ok());
    let _edit = credentials.start_edit(revision).unwrap();
    clear(handle);
    assert!(
        credentials
            .finish_edit(revision, Some(Fixture::key(provider)))
            .is_err()
    );
    for provider in PROVIDERS {
        assert!(check_conversation_key(handle, provider, 1).is_err());
        let status = block_on(provider_status(handle.clone(), provider)).unwrap();
        assert_eq!(json!(status), json!({"revision":2,"state":"saved"}));
    }
}

#[test]
fn malformed_keys_cannot_reach_a_request() {
    for provider in PROVIDERS {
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
            let mut invalid = Fixture::key(provider);
            invalid.push_str(suffix);
            assert!(provider.validate(&invalid).is_err());
        }
        for invalid in ["sk-admin-fiction", "sk-or-v2-fiction", "AQ.", "sk-or-v1-"] {
            assert!(provider.validate(invalid).is_err());
        }
    }
}
