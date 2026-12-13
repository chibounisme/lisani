use super::*;
use futures_util::{SinkExt, StreamExt};
use tokio::net::{TcpListener, TcpStream};
use tokio_tungstenite::{WebSocketStream, accept_async, tungstenite::Message};

type Peer = WebSocketStream<TcpStream>;
const MODEL: &str = "gpt-realtime-2.1-mini";
const SCENE: &str = "Play the receptionist at a fictional clinic.";

async fn send(peer: &mut Peer, event: Value) {
    peer.send(Message::text(event.to_string())).await.unwrap();
}

async fn next(peer: &mut Peer, kind: &str) -> Value {
    let message = peer.next().await.unwrap().unwrap();
    let event: Value = serde_json::from_slice(&message.into_data()).unwrap();
    assert_eq!(event["type"], kind);
    event
}

fn pcm_format(rate: u32) -> Value {
    json!({"format": {"type":"audio/pcm", "rate":rate}})
}

async fn session(hosted: bool) -> (Realtime, Peer) {
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let port = listener.local_addr().unwrap().port();
    let client = async {
        let url = format!("ws://127.0.0.1:{port}/v1/realtime");
        let socket = connect(&url, "fictional-key").await.unwrap();
        configure(socket, hosted.then_some(MODEL), "marin", SCENE)
            .await
            .unwrap()
    };
    let server = async {
        let mut peer = accept_async(listener.accept().await.unwrap().0)
            .await
            .unwrap();
        let mut audio = json!({
            "input": pcm_format(if hosted { 24_000 } else { 16_000 }),
            "output": pcm_format(24_000)
        });
        audio["input"]["turn_detection"] = Value::Null;
        send(
            &mut peer,
            json!({"type":"session.created", "session":{"audio":audio}}),
        )
        .await;
        let update = next(&mut peer, "session.update").await;
        let session = &update["session"];
        assert_eq!(session["type"], "realtime");
        assert_eq!(session["instructions"], SCENE);
        if hosted {
            assert_eq!(session["output_modalities"], json!(["audio"]));
            assert_eq!(session["audio"]["input"], audio["input"]);
            assert_eq!(session["audio"]["output"]["voice"], "marin");
        } else {
            assert_eq!(session["output_modalities"], json!(["text", "audio"]));
            assert!(session.get("audio").is_none());
        }
        send(
            &mut peer,
            json!({"type":"session.updated", "session":{"audio":audio}}),
        )
        .await;
        peer
    };
    tokio::join!(client, server)
}

async fn created(peer: &mut Peer, id: &str) {
    next(peer, "response.create").await;
    send(
        peer,
        json!({"type":"response.created","response":{"id":id}}),
    )
    .await;
}

async fn reply(peer: &mut Peer, id: &str, hosted: bool) {
    created(peer, id).await;
    let caption = if hosted {
        "response.output_audio_transcript.delta"
    } else {
        "response.output_text.delta"
    };
    for part in ["How can ", "I help?"] {
        send(peer, json!({"type":caption,"response_id":id,"delta":part})).await;
        send(
            peer,
            json!({"type":"response.output_audio.delta","response_id":id,"delta":"AAABAA=="}),
        )
        .await;
    }
    send(
        peer,
        json!({"type":"response.done","response":{
            "id":id, "status":"completed", "usage":{
                "input_tokens":100, "output_tokens":100,
                "input_token_details":{"text_tokens":100,"audio_tokens":0,"cached_tokens":0},
                "output_token_details":{"text_tokens":0,"audio_tokens":100}
            }
        }}),
    )
    .await;
}

#[tokio::test]
async fn openai_waits_for_manual_commit_and_keeps_context() {
    let (mut client, mut peer) = session(true).await;
    let mut output = Output::test();
    let (first, ()) = tokio::join!(client.respond(Input::Opening, &mut output), async {
        let item = next(&mut peer, "conversation.item.create").await;
        assert_eq!(item["item"]["content"][0]["text"], OPENING);
        reply(&mut peer, "first", true).await;
    });
    let first = first.unwrap();
    assert_eq!(first.text, "How can I help?");
    assert_eq!(first.cost_usd, Some(0.00206));
    assert_eq!(output.audio_bytes, 8);

    let recording = vec![0.25; 32_000];
    let (second, ()) = tokio::join!(
        client.respond(Input::Audio(&recording), &mut output),
        async {
            next(&mut peer, "input_audio_buffer.clear").await;
            for _ in 0..2 {
                let chunk = next(&mut peer, "input_audio_buffer.append").await;
                assert_eq!(
                    STANDARD
                        .decode(chunk["audio"].as_str().unwrap())
                        .unwrap()
                        .len(),
                    48_000
                );
            }
            next(&mut peer, "input_audio_buffer.commit").await;
            reply(&mut peer, "second", true).await;
        }
    );
    assert!(second.is_ok());
    assert_eq!(output.audio_bytes, 16);
}

#[tokio::test]
async fn local_uses_announced_rate_and_interleaved_text() {
    let (mut client, mut peer) = session(false).await;
    let mut output = Output::test();
    let recording = vec![0.0; 16_000];
    let (reply, ()) = tokio::join!(
        client.respond(Input::Audio(&recording), &mut output),
        async {
            let chunk = next(&mut peer, "input_audio_buffer.append").await;
            assert_eq!(
                STANDARD
                    .decode(chunk["audio"].as_str().unwrap())
                    .unwrap()
                    .len(),
                32_000
            );
            next(&mut peer, "input_audio_buffer.commit").await;
            reply(&mut peer, "local", false).await;
        }
    );
    let reply = reply.unwrap();
    assert_eq!(reply.text, "How can I help?");
    assert_eq!(reply.cost_usd, None);
    assert_eq!(output.audio_bytes, 8);
}

#[tokio::test]
async fn refuses_wrong_turn_bad_audio_and_missing_speech() {
    for event in [
        json!({"type":"response.output_audio.delta", "response_id":"earlier", "delta":"AAA="}),
        json!({"type":"response.output_audio.delta", "response_id":"current", "delta":"bad!"}),
        json!({"type":"response.output_audio.delta", "response_id":"current", "delta":"AA=="}),
        json!({"type":"response.done", "response":{"status":"completed","id":"current"}}),
    ] {
        let (mut client, mut peer) = session(false).await;
        let mut output = Output::test();
        let (result, ()) = tokio::join!(
            client.respond(Input::Text("Thursday?"), &mut output),
            async {
                let item = next(&mut peer, "conversation.item.create").await;
                assert_eq!(item["item"]["content"][0]["text"], "Thursday?");
                created(&mut peer, "current").await;
                send(&mut peer, event).await;
            }
        );
        assert!(result.is_err());
        assert_eq!(output.audio_bytes, 0);
    }
}

#[tokio::test]
async fn surfaces_limit_without_echoing_error_body() {
    let (mut client, mut peer) = session(true).await;
    let mut output = Output::test();
    let (result, ()) = tokio::join!(client.respond(Input::Opening, &mut output), async {
        next(&mut peer, "conversation.item.create").await;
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

#[test]
fn rejects_unsupported_audio_and_unknown_error_details() {
    assert_eq!(rate(&pcm_format(1)), Err(FORMAT));
    assert_eq!(rate(&pcm_format(u32::MAX)), Err(FORMAT));
    assert_eq!(
        rate(&json!({"format":{"type":"audio/mpeg","rate":24_000}})),
        Err(FORMAT)
    );
    let unknown = json!({"message":"fictional private detail"});
    assert_eq!(failure(&unknown), INVALID);
}

#[tokio::test]
async fn only_the_local_model_can_complete_a_caption_without_audio() {
    for hosted in [true, false] {
        let (mut client, mut peer) = session(hosted).await;
        let mut output = Output::test();
        let (result, ()) = tokio::join!(client.respond(Input::Opening, &mut output), async {
            next(&mut peer, "conversation.item.create").await;
            created(&mut peer, "a").await;
            send(
                &mut peer,
                json!({"type":"response.output_text.delta","response_id":"a","delta":"Thursday?"}),
            )
            .await;
            send(
                &mut peer,
                json!({"type":"response.done","response":{"id":"a","status":"completed"}}),
            )
            .await;
        });
        assert_eq!(result.is_ok(), !hosted);
        assert_eq!(output.audio_bytes, 0);
    }
}
