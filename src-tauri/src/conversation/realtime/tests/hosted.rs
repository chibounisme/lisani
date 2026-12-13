use super::*;

#[tokio::test]
async fn surfaces_limit_without_echoing_error_body() {
    let (mut client, mut peer) = session(true).await;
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
    for input in [Input::Text("Thursday?"), Input::Audio(&[0.25; 3200])] {
        let (mut client, mut peer) = session(true).await;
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
            "The provider stopped the reply with its content filter.",
        ),
        ("other", INVALID),
    ] {
        let (mut client, mut peer) = session(true).await;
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
