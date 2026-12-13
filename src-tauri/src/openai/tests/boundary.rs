use super::*;
use crate::openai::network::Job;

#[test]
fn a_pending_key_change_cannot_send_with_the_previous_key() {
    let state = credentials();
    let (revision, edit) = state.start_edit().unwrap();
    assert!(state.approve(revision, true).is_err());
    drop(edit);
    assert!(state.approve(revision, true).is_ok());
    assert!(state.mock.visits.lock().unwrap().is_empty());
}

#[test]
fn a_late_prompt_cannot_activate_a_key_after_the_window_closes() {
    let app = mock_builder()
        .manage(credentials())
        .build(mock_context(noop_assets()))
        .unwrap();
    let state = app.state::<Credentials>();
    let (revision, edit) = state.start_edit().unwrap();
    assert!(state.start_edit().is_err());
    clear(app.handle());
    assert!(matches!(
        state.finish_edit(revision, Storage::Session, Some(key())),
        Err(CHANGED)
    ));
    drop(edit);
    let (next, _second_edit) = state.start_edit().unwrap();
    assert!(matches!(state.approve(next, true), Err(MISSING)));
    assert!(
        state
            .finish_edit(next, Storage::Session, Some(key()))
            .is_ok()
    );
    assert!(state.mock.visits.lock().unwrap().is_empty());
}

#[test]
fn only_bounded_single_line_credentials_can_reach_the_http_client() {
    for size in [0, 1, 8, 510, 1024] {
        let malformed = Secret::new(format!("sk-{}", "x".repeat(size)));
        assert!(matches!(
            Provider::Openai.validate(&malformed),
            Err(INVALID)
        ));
    }
    for suffix in [" ", "\n", "\r", "\0", "💬", ":", ",", "."] {
        let mut malformed = key();
        malformed.push_str(suffix);
        assert!(matches!(
            Provider::Openai.validate(&malformed),
            Err(INVALID)
        ));
    }
    for size in [9, 509] {
        assert!(
            Provider::Openai
                .validate(&format!("sk-{}", "x".repeat(size)))
                .is_ok()
        );
    }
}

fn suggestion(focus: &str, quote: &str) -> Value {
    answer(json!({
        "focus": focus, "quote": quote, "moment": null,
        "insight": "The request comes after the background.",
        "retry": "Start with the request and explain the reason second."
    }))
}

#[test]
fn invalid_utf8_is_rejected_instead_of_replacing_a_character_in_a_quote() {
    let bad = tauri::http::Response::new(vec![b'"', 0xff, b'"']);
    assert!(block_on(network::read(Response::from(bad), false)).is_err());
    let text = "Ask for the café stop ☕.";
    let malformed = suggestion("detail", "Ask for the cafe\u{301} stop ☕.");
    assert!(Goal::Auto.parse(None, text, malformed).is_err());
    let valid = suggestion("detail", "Ask for the café stop ☕.");
    assert!(Goal::Auto.parse(None, text, valid).is_ok());
}

#[test]
fn a_moved_opening_has_to_preserve_a_complete_later_statement_after_repairs() {
    let opening = |text: &str, quote: &str| {
        Goal::Auto
            .parse(None, text, suggestion("opening", quote))
            .is_ok()
    };
    for text in ["I can’t publish", "I can't publish", "I can not publish"] {
        for quote in ["I can", "publish"] {
            assert!(!opening(text, quote));
            assert!(!opening(&format!("Here is why. {text}"), quote));
            assert!(
                Goal::Auto
                    .parse(None, text, suggestion("detail", quote))
                    .is_err()
            );
        }
    }
    for (text, quote) in [
        (
            "We have a problem. I can publish it. No, I can’t publish it.",
            "I can publish it.",
        ),
        (
            "We have a problem. I can publish it. I cannot publish it.",
            "I can publish it.",
        ),
        ("I can’t publish it. I can publish it.", "I can publish it."),
        (
            "We agreed. We will deliver. We won't deliver.",
            "We will deliver.",
        ),
        (
            "One last thing. Tuesday afternoon works. No, Friday afternoon.",
            "Tuesday afternoon works.",
        ),
    ] {
        assert!(!opening(text, quote), "{text}");
    }
    assert!(opening(
        "I can’t publish it. I can send a draft.",
        "I can send a draft."
    ));
    assert!(!opening("Tuesday, sorry, Thursday", "Tuesday"));
    assert!(!opening("Tuesday, sorry, Thursday", "Thursday"));
    assert!(!opening(
        "Wait. I recommend Tuesday. Sorry, I recommend Thursday.",
        "I recommend Tuesday"
    ));
    let leading = "I recommend we wait. Both payments failed.";
    assert!(!opening(leading, "I recommend we wait"));
    assert!(!opening(leading, "Both payments failed."));
    assert!(opening(
        "Both payments failed. I recommend we wait.",
        "I recommend we wait"
    ));
    assert!(opening(
        "No, actually, both payments failed. I recommend we wait.",
        "I recommend we wait."
    ));
    assert!(!opening(
        "Both payments failed. I recommend we wait until Friday.",
        "I recommend we wait"
    ));
    assert!(opening(
        "Both payments failed. I can’t publish.",
        "I can’t publish."
    ));
}

#[test]
fn late_provider_text_cannot_survive_replacing_or_forgetting_the_key() {
    let state = credentials();
    state
        .mock
        .respond(200, json!({"text":"A reply for the old key."}));
    block_on(async {
        let mut pending = std::pin::pin!(state.send(1, true, Job::Transcribe(vec![])));
        std::future::poll_fn(|context| {
            assert!(pending.as_mut().poll(context).is_pending());
            std::task::Poll::Ready(())
        })
        .await;
        state.replace(Storage::None, None).unwrap();
        assert_eq!(pending.await, Err(CHANGED));
    });
}

#[test]
fn timeout_has_no_retry_or_provider_body_and_the_guard_is_released() {
    let state = credentials();
    state.mock.respond(0, json!("fictional secret"));
    let result = block_on(state.send(1, true, Job::Transcribe(vec![])));
    let message = result.unwrap_err();
    assert!(message.contains("Check usage"));
    assert!(!message.contains("fictional"));
    assert_eq!(state.mock.visits.lock().unwrap().len(), 1);
    assert!(state.approve(1, true).is_ok());
}

#[test]
fn an_active_key_cannot_be_sent_in_a_prompt_or_echoed_as_a_transcript() {
    let state = credentials();
    let body = json!({"input": key().as_str()});
    assert!(block_on(state.send(1, true, Job::Coach(body))).is_err());
    assert!(state.mock.visits.lock().unwrap().is_empty());
    state.mock.respond(200, json!({"text": key().as_str()}));
    let error = block_on(state.send(1, true, Job::Transcribe(vec![]))).unwrap_err();
    assert!(!error.contains("fiction"));
}
