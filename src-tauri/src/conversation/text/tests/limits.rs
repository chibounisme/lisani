use super::*;

#[tokio::test]
async fn refuses_audio_untrusted_urls_foreign_keys_and_accidental_pastes_before_any_request() {
    let mut dialogue = Dialogue::default();
    let a = key();
    let b = router_key();
    for (model, key) in [
        ("http://127.0.0.1:5000/api", None),
        ("qwen3:4b-cloud", None),
        ("qwen3:4b", None),
        ("qwen3:4b-instruct", Some(a.as_str())),
        (LUNA, None),
        (LUNA, Some(&b)),
        ("openai/gpt-6-luna", Some(&a)),
        ("google/gemini-3.1-flash-lite:free", Some(&b)),
    ] {
        assert!(
            dialogue
                .respond(model, key, SCENE, Input::Opening, &mut Output::test())
                .await
                .is_err()
        );
    }
    for input in [
        Input::Audio(&[0.0]),
        Input::Text(" "),
        Input::Text(&"x".repeat(8193)),
        Input::Text(&a),
        Input::Text(&b),
        Input::Text(&format!("AQ.{}", "fiction".repeat(2))),
    ] {
        assert!(dialogue.luna(input).await.is_err());
    }
    assert!(dialogue.mock.requests.is_empty());
}

#[tokio::test]
async fn old_history_expires_in_complete_turns_and_never_moves_to_a_different_provider() {
    let mut dialogue = Dialogue::default();
    for index in 0..10 {
        dialogue.queue(response("What about next week?"));
        dialogue
            .luna(Input::Text(&format!("I can’t do day {index}.")))
            .await
            .unwrap();
    }
    assert_eq!(dialogue.turns.len(), HISTORY_TURNS);
    assert_eq!(dialogue.turns.front().unwrap().0, "I can’t do day 4.");
    assert!(
        dialogue
            .respond(
                "openai/gpt-6-luna",
                Some(&router_key()),
                SCENE,
                Input::Text("Can we chat?"),
                &mut Output::test()
            )
            .await
            .is_err()
    );
    assert_eq!(dialogue.mock.requests.len(), 10);
    dialogue.remember(&"a".repeat(5_200), "Okay.");
    dialogue.remember(&"b".repeat(8_192), &"📚".repeat(420));
    assert_eq!(dialogue.turns.len(), 1);
    assert!(dialogue.turns.front().unwrap().0.starts_with('b'));
}

#[tokio::test]
async fn interrupted_requests_and_closed_channels_do_not_add_a_turn() {
    let mut dialogue = Dialogue::default();
    dialogue.queue(response(PROMPT));
    {
        let mut pending = std::pin::pin!(dialogue.luna(Input::Opening));
        std::future::poll_fn(|context| {
            assert!(pending.as_mut().poll(context).is_pending());
            std::task::Poll::Ready(())
        })
        .await;
    }
    assert_eq!(dialogue.mock.requests.len(), 1);
    assert!(dialogue.turns.is_empty());
    dialogue.queue(response(PROMPT));
    let mut closed = Output::new(Channel::new(
        |_| Err(std::io::Error::other("closed").into()),
    ));
    assert!(
        dialogue
            .respond(LUNA, Some(&key()), SCENE, Input::Opening, &mut closed)
            .await
            .is_err()
    );
    assert!(dialogue.turns.is_empty());
    assert!(dialogue.session.is_none());
}

#[tokio::test]
async fn errors_never_echo_provider_bodies_retry_or_change_history() {
    let mut dialogue = Dialogue::default();
    for status in [200, 302, 401, 402, 403, 404, 429, 500] {
        dialogue
            .mock
            .replies
            .push_back((status, format!(r#"{{"error":"{}"}}"#, key()).into_bytes()));
        let error = dialogue.luna(Input::Opening).await.err().unwrap();
        assert!(!error.contains("fiction"));
    }
    for invalid in [vec![0xff], vec![b' '; 128_001]] {
        dialogue.mock.replies.push_back((200, invalid));
        assert!(dialogue.luna(Input::Opening).await.is_err());
    }
    assert!(dialogue.turns.is_empty());
    assert_eq!(dialogue.mock.requests.len(), 10);
}

#[test]
fn partial_unsafe_or_unexpected_replies_cannot_reach_the_captions_or_the_voice() {
    let secret = key();
    let endpoint = Endpoint::Openai(&secret);
    for invalid in [
        " ",
        "Assistant: Hello",
        "Check https://invalid.example",
        "**Hello**",
        "<think>yes</think>",
        "Hello\0",
        &secret,
        &router_key(),
        &"no ".repeat(71),
        &"x".repeat(421),
    ] {
        assert!(endpoint.parse(&response(invalid)).is_err());
    }
    for (field, value) in [
        ("status", json!("incomplete")),
        ("incomplete_details", json!({"reason":"max_output_tokens"})),
        ("output", json!([{"type":"function_call"}])),
        (
            "output",
            json!([{"type":"message","role":"assistant","content":[{"type":"refusal"}]}]),
        ),
        ("error", json!({"details":"fiction"})),
    ] {
        let mut bad = response(PROMPT);
        bad[field] = value;
        assert!(endpoint.parse(&bad).is_err());
    }
    let mut reply = response(PROMPT);
    reply["usage"]["total_tokens"] = json!(4);
    assert_eq!(endpoint.parse(&reply).unwrap().cost_usd, None);
}

#[test]
fn router_requires_complete_assistant_messages_without_tools() {
    let secret = router_key();
    let router = Endpoint::select("openai/gpt-6-luna", Some(&secret)).unwrap();
    for message in [
        json!({"role":"system","content":"Hello"}),
        json!({"role":"assistant","content":"Hello","tool_calls":[{}]}),
        json!({"role":"assistant","content":"Hello","refusal":"No"}),
    ] {
        let hosted = json!({"choices":[{"finish_reason":"stop","message":message}]});
        assert!(router.parse(&hosted).is_err());
    }
    let partial = json!({"choices":[{"finish_reason":"length","message":chat(PROMPT)}]});
    assert!(router.parse(&partial).is_err());
}
