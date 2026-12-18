use super::*;

#[tokio::test]
async fn refuses_audio_foreign_keys_and_accidental_pastes_before_any_request() {
    let mut dialogue = Dialogue::default();
    let openai = key();
    let router = router_key();
    let foreign = format!("AQ.{}", "fiction".repeat(2));
    for secret in ["", &router, &foreign] {
        assert!(
            dialogue
                .respond(secret, SCENE, Input::Opening, &mut Output::test())
                .await
                .is_err()
        );
    }
    for input in [
        Input::Audio(&[0.0]),
        Input::Text(" "),
        Input::Text(&"x".repeat(8193)),
        Input::Text(&openai),
        Input::Text(&router),
        Input::Text(&foreign),
    ] {
        assert!(dialogue.luna(input).await.is_err());
    }
    assert!(dialogue.mock.requests.is_empty());
}

#[tokio::test]
async fn old_history_expires_in_complete_turns_and_never_uses_a_foreign_key() {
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
                &router_key(),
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
    let mut closed = Output::new(Some(Channel::new(|_| {
        Err(std::io::Error::other("closed").into())
    })));
    assert!(
        dialogue
            .respond(&key(), SCENE, Input::Opening, &mut closed)
            .await
            .is_err()
    );
    assert!(dialogue.turns.is_empty());
    assert!(dialogue.client.is_none());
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
        assert!(reply::parse(&response(invalid), &secret, false).is_err());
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
        assert!(reply::parse(&bad, &secret, false).is_err());
    }
}

#[test]
fn valid_replies_survive_unknown_or_inconsistent_usage_without_a_false_estimate() {
    let mut data = response(PROMPT);
    data["usage"]["input_tokens_details"] = json!({"cached_tokens": 50});
    let reply = reply::parse(&data, &key(), false).unwrap();
    assert_eq!(reply.tokens.unwrap().cached, 50);
    assert_eq!(reply.cost_usd, None);
    for usage in [
        Value::Null,
        json!({"input_tokens":200, "output_tokens":20, "total_tokens":4}),
        json!({"input_tokens":200, "output_tokens":-2}),
        json!({"input_tokens":200, "output_tokens":20, "input_tokens_details":{"cached_tokens":201}}),
        json!({"input_tokens":u64::MAX, "output_tokens":20}),
    ] {
        data["usage"] = usage;
        let reply = reply::parse(&data, &key(), false).unwrap();
        assert_eq!(reply.text, PROMPT);
        assert_eq!(reply.tokens, None);
        assert_eq!(reply.cost_usd, None);
    }
}

#[tokio::test]
async fn context_overflow_reports_no_provider_text_and_does_not_retry() {
    let mut dialogue = Dialogue::default();
    dialogue.remember(OPENING, PROMPT);
    dialogue.remember("Thursday.", "What time?");
    dialogue.mock.replies.push_back((
        400,
        serde_json::to_vec(&json!({
            "error":{"code":"context_length_exceeded","message":"private error details"}
        }))
        .unwrap(),
    ));
    let review = Input::Feedback {
        prompt: "Assess this exchange.".into(),
        scene: json!({}),
        answers: 1,
    };
    assert_eq!(dialogue.luna(review).await.err(), Some(feedback::TOO_LONG));
    assert_eq!(dialogue.mock.requests.len(), 1);
}
