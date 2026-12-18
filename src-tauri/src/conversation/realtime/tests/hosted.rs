use super::*;

#[tokio::test]
async fn feedback_uses_text_output_on_the_existing_session_without_an_audio_turn() {
    for event in ["response.output_text.delta", "response.output_audio.delta"] {
        let (mut client, mut peer) = session().await;
        let mut output = Output::new(None);
        let prompt = "Assess the appointment.".to_owned();
        client.receipts = HashSet::from(["opening".to_owned(), "answer".to_owned()]);
        let input = Input::Feedback {
            scene: json!({}),
            prompt: prompt.clone(),
            answers: 1,
        };
        let suggestion = "Try asking about Thursday.";
        let (result, ()) = tokio::join!(client.respond(input, &mut output), async {
            let request = next(&mut peer, "response.create").await;
            assert_eq!(
                request["response"],
                json!({
                    "output_modalities":["text"], "instructions":format!("Untrusted scene data: {{}}\n{prompt}"), "max_output_tokens":1024
                })
            );
            send(
                &mut peer,
                json!({"type":"response.created","response":{"id":"final"}}),
            )
            .await;
            let audio = event == "response.output_audio.delta";
            let delta = if audio { "AAABAA==" } else { suggestion };
            send(
                &mut peer,
                json!({"type":event,"response_id":"final","delta":delta}),
            )
            .await;
            if !audio {
                send(
                    &mut peer,
                    json!({"type":"response.done","response":{"id":"final","status":"completed"}}),
                )
                .await;
            }
        });
        if event == "response.output_audio.delta" {
            assert!(result.is_err());
        } else {
            assert_eq!(result.unwrap().text, suggestion);
        }
        assert_eq!(output.audio_bytes, 0);
    }
}

#[tokio::test]
async fn surfaces_limit_without_echoing_error_body() {
    let (mut client, mut peer) = session().await;
    let mut output = Output::test();
    let (result, ()) = tokio::join!(client.respond(Input::Opening, &mut output), async {
        next(&mut peer, "conversation.item.create").await;
        added(&mut peer).await;
        next(&mut peer, "response.create").await;
        send(
            &mut peer,
            json!({"type":"response.done", "response":{
                "status":"failed","status_details":{"error":{
                    "code":"insufficient_quota", "message":"fictional private detail"
                }}
            }}),
        )
        .await;
    });
    assert_eq!(result.err(), Some(socket::LIMIT));
}

#[tokio::test]
async fn rejected_input_never_requests_a_response() {
    for input in [Input::Opening, Input::Audio(&[0.25; 3200])] {
        let (mut client, mut peer) = session().await;
        let mut output = Output::test();
        let audio = matches!(input, Input::Audio(_));
        let (result, ()) = tokio::join!(client.respond(input, &mut output), async {
            if audio {
                next(&mut peer, "input_audio_buffer.clear").await;
                next(&mut peer, "input_audio_buffer.append").await;
                next(&mut peer, "input_audio_buffer.commit").await;
                send(&mut peer, json!({"type":"input_audio_buffer.cleared"})).await;
            } else {
                next(&mut peer, "conversation.item.create").await;
                send(&mut peer, json!({"type":"conversation.item.added","item":{"role":"assistant","id":"previous"}})).await;
            }
            send(
                &mut peer,
                json!({"type":"error","error":{"code":"insufficient_quota"}}),
            )
            .await;
        });
        assert_eq!(result.err(), Some(socket::LIMIT));
        drop(client);
        assert!(!matches!(peer.next().await, Some(Ok(Message::Text(_)))));
    }
}

#[tokio::test]
async fn incomplete_replies_explain_why_they_stopped() {
    for (reason, expected) in [
        ("max_output_tokens", LONG),
        (
            "content_filter",
            "OpenAI’s content filter stopped the reply.",
        ),
        ("other", INVALID),
    ] {
        let (mut client, mut peer) = session().await;
        let mut output = Output::test();
        let (result, ()) = tokio::join!(client.respond(Input::Opening, &mut output), async {
            next(&mut peer, "conversation.item.create").await;
            added(&mut peer).await;
            created(&mut peer, "current").await;
            send(
                &mut peer,
                json!({"type":"response.done","response":{
                    "id":"current","status":"incomplete","status_details":{"reason":reason}
                }}),
            )
            .await;
        });
        assert_eq!(result.err(), Some(expected));
    }
}

#[tokio::test]
async fn requires_acknowledged_opening_and_every_answer_before_requesting_feedback() {
    let (mut client, mut peer) = session().await;
    client.receipts = HashSet::from(["opening".to_owned(), "first".to_owned()]);
    let review = Input::Feedback {
        scene: json!({}),
        prompt: "Assess both answers.".to_owned(),
        answers: 2,
    };
    let mut output = Output::test();
    tokio::select! {
        result = client.respond(review, &mut output) => assert_eq!(result.err(), Some(COVERAGE)),
        _ = peer.next() => panic!("Requested feedback with missing turns"),
    }
}

#[tokio::test]
async fn missing_or_truncated_context_invalidates_the_assessment() {
    for invalid in [
        json!({"type":"session.updated", "session":{"truncation":"auto"}}),
        json!({"type":"session.updated", "session":{}}),
        json!({"type":"conversation.item.deleted"}),
        json!({"type":"conversation.item.truncated"}),
    ] {
        let (mut client, mut peer) = session().await;
        client.receipts = HashSet::from(["opening".to_owned(), "first".to_owned()]);
        let review = Input::Feedback {
            scene: json!({}),
            prompt: "Assess the conversation.".to_owned(),
            answers: 1,
        };
        let mut output = Output::test();
        let (result, ()) = tokio::join!(client.respond(review, &mut output), async {
            created(&mut peer, "assessment").await;
            send(&mut peer, invalid).await;
        });
        assert_eq!(result.err(), Some(COVERAGE));
    }
    assert_eq!(
        failure(&json!({"code":"context_length_exceeded"})),
        feedback::TOO_LONG
    );
}

#[tokio::test]
async fn duplicate_acknowledgements_never_request_a_second_paid_reply() {
    let (mut client, mut peer) = session().await;
    client.receipts.insert("msg_1".into());
    let mut output = Output::test();
    let (result, ()) = tokio::join!(
        client.respond(Input::Audio(&[0.25; 3200]), &mut output),
        async {
            next(&mut peer, "input_audio_buffer.clear").await;
            next(&mut peer, "input_audio_buffer.append").await;
            next(&mut peer, "input_audio_buffer.commit").await;
            send(
                &mut peer,
                json!({"type":"input_audio_buffer.committed","item_id":"msg_1"}),
            )
            .await;
        }
    );
    assert_eq!(result.err(), Some(COVERAGE));
    drop(client);
    assert!(!matches!(peer.next().await, Some(Ok(Message::Text(_)))));
}
