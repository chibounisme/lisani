use crate::openai::{
    Credentials, Edit, Provider, ProviderKeys, Secret, Storage, check_conversation_key, clear,
    conversation_key, forget_openai_key, forget_provider_key, openai_status, provider_status,
};
use serde_json::json;
use tauri::{
    Manager,
    async_runtime::block_on,
    test::{MockRuntime, mock_builder, mock_context, noop_assets},
};

const PROVIDERS: [Provider; 3] = [Provider::Openai, Provider::Gemini, Provider::Openrouter];

fn key(provider: Provider) -> Secret {
    let prefix = match provider {
        Provider::Openai => "sk-proj-",
        Provider::Gemini => "AQ.",
        Provider::Openrouter => "sk-or-v1-",
    };
    Secret::new(format!("{prefix}{}", "fiction".repeat(3)))
}

fn connected() -> tauri::App<MockRuntime> {
    let app = mock_builder()
        .manage(Credentials::default())
        .manage(ProviderKeys::default())
        .build(mock_context(noop_assets()))
        .unwrap();
    for provider in PROVIDERS {
        block_on(Edit::Session(key(provider)).run(app.handle(), provider, 0)).unwrap();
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
fn only_confirmed_conversations_can_use_the_selected_key() {
    let app = connected();
    let handle = app.handle();
    for provider in PROVIDERS {
        let status = provider_status(handle.clone(), provider).unwrap();
        assert_eq!(json!(status), json!({"revision":1,"storage":"session"}));
        assert!(conversation_key(handle, provider, 1, false).is_err());
        assert!(conversation_key(handle, provider, 0, true).is_err());
        assert!(conversation_key(handle, provider, 1, true).unwrap() == key(provider));
        assert!(check_conversation_key(handle, provider, 1).is_ok());
    }
    let openai = app.state::<Credentials>();
    let (secret, _busy) = openai.approve(1, true).unwrap();
    assert!(secret == key(Provider::Openai));
    assert!(conversation_key(handle, Provider::Openai, 1, true).is_err());
    assert!(conversation_key(handle, Provider::Gemini, 1, true).is_ok());
}

#[test]
fn disconnecting_a_provider_only_invalidates_its_own_conversations() {
    let app = connected();
    let handle = app.handle();
    let forgotten = block_on(forget_provider_key(handle.clone(), Provider::Gemini, false)).unwrap();
    assert_eq!(json!(forgotten), json!({"revision":2,"storage":"none"}));
    for revision in [1, 2] {
        assert!(check_conversation_key(handle, Provider::Gemini, revision).is_err());
        assert!(conversation_key(handle, Provider::Gemini, revision, true).is_err());
    }
    assert!(check_conversation_key(handle, Provider::Openai, 1).is_ok());
    block_on(forget_openai_key(handle.clone(), false)).unwrap();
    assert!(check_conversation_key(handle, Provider::Openai, 1).is_err());
    assert!(check_conversation_key(handle, Provider::Openrouter, 1).is_ok());
    assert_eq!(
        json!(openai_status(app.state()).unwrap()),
        json!({"revision":2,"storage":"none"})
    );
}

#[test]
fn cancelling_entry_keeps_the_key_and_reloading_drops_all_late_results() {
    let app = connected();
    let handle = app.handle();
    let provider = Provider::Openrouter;
    let credentials = provider.credentials(handle).unwrap();
    let (revision, edit) = credentials.start_edit().unwrap();
    assert!(check_conversation_key(handle, provider, revision).is_err());
    assert!(conversation_key(handle, provider, revision, true).is_err());
    drop(edit);
    assert!(check_conversation_key(handle, provider, revision).is_ok());
    let (revision, _edit) = credentials.start_edit().unwrap();
    clear(handle);
    assert!(
        credentials
            .finish_edit(revision, Storage::Session, Some(key(provider)))
            .is_err()
    );
    for provider in PROVIDERS {
        assert!(check_conversation_key(handle, provider, 1).is_err());
        let status = provider_status(handle.clone(), provider).unwrap();
        assert_eq!(json!(status), json!({"revision":2,"storage":"none"}));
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
            let mut invalid = key(provider);
            invalid.push_str(suffix);
            assert!(provider.validate(&invalid).is_err());
        }
        for invalid in ["sk-admin-fiction", "sk-or-v2-fiction", "AQ.", "sk-or-v1-"] {
            assert!(provider.validate(invalid).is_err());
        }
    }
}
