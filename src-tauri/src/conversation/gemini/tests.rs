use super::*;
use futures_util::{SinkExt, StreamExt};
use tokio::net::{TcpListener, TcpStream};
use tokio_tungstenite::{WebSocketStream, accept_async, tungstenite::Message};

type Peer = WebSocketStream<TcpStream>;

async fn send(peer: &mut Peer, event: Value) {
    peer.send(Message::binary(serde_json::to_vec(&event).unwrap()))
        .await
        .unwrap();
}

async fn next(peer: &mut Peer) -> Value {
    let message = peer.next().await.unwrap().unwrap();
    serde_json::from_slice(&message.into_data()).unwrap()
}

async fn session() -> (Gemini, Peer) {
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let url = format!("ws://{}/voice", listener.local_addr().unwrap());
    let client = async {
        let socket = Socket::connect(&url, &[("x-goog-api-key", "fictional-key")])
            .await
            .unwrap();
        configure(socket, "Kore", "Play the receptionist.", "French")
            .await
            .unwrap()
    };
    let server = async {
        let mut peer = accept_async(listener.accept().await.unwrap().0)
            .await
            .unwrap();
        let setup = next(&mut peer).await;
        let setup = &setup["setup"];
        let config = &setup["generationConfig"];
        assert_eq!(setup["model"], "models/gemini-4-live");
        assert_eq!(config["speechConfig"]["languageCode"], "fr");
        assert_eq!(
            config["speechConfig"]["voiceConfig"]["prebuiltVoiceConfig"]["voiceName"],
            "Kore"
        );
        assert_eq!(config["thinkingConfig"]["thinkingLevel"], "MINIMAL");
        assert_eq!(
            setup["realtimeInputConfig"]["automaticActivityDetection"]["disabled"],
            true
        );
        assert!(setup["outputAudioTranscription"].is_object());
        assert!(setup.get("inputAudioTranscription").is_none());
        send(&mut peer, json!({"setupComplete":{}})).await;
        peer
    };
    tokio::join!(client, server)
}

#[tokio::test]
async fn streams_all_audio_parts_and_waits_for_the_complete_turn() {
    let (mut client, mut peer) = session().await;
    let mut output = Output::test();
    let part = json!({"inlineData":{"data":"AAABAA==","mimeType":"audio/pcm;rate=24000"}});
    let (reply, ()) = tokio::join!(client.respond(Input::Opening, &mut output), async {
        let first = next(&mut peer).await;
        let content = &first["clientContent"];
        assert_eq!(content["turns"][0]["parts"][0]["text"], OPENING);
        assert_eq!(content["turnComplete"], true);
        send(
            &mut peer,
            json!({"serverContent":{
                "modelTurn":{"parts":[part,{"thought":true,"text":"hidden"},part]},
                "outputTranscription":{"text":"Bon"}
            }}),
        )
        .await;
        send(
            &mut peer,
            json!({"serverContent":{"turnComplete":true,"interactionStatus":"IN_PROGRESS"}}),
        )
        .await;
        send(
            &mut peer,
            json!({"serverContent":{
                "outputTranscription":{"text":"jour."}, "generationComplete":true
            }}),
        )
        .await;
        send(
            &mut peer,
            json!({"serverContent":{"turnComplete":true,"interactionStatus":"IDLE"}}),
        )
        .await;
    });
    let reply = reply.unwrap();
    assert_eq!(reply.text, "Bonjour.");
    assert_eq!(output.audio_bytes, 8);
    assert_eq!(reply.cost_usd, None);
}

#[tokio::test]
async fn submitted_audio_has_exactly_one_start_and_end() {
    let (mut client, mut peer) = session().await;
    let mut output = Output::test();
    let recording = vec![0.0; 4_800];
    let (result, ()) = tokio::join!(
        client.respond(Input::Audio(&recording), &mut output),
        async {
            assert_eq!(
                next(&mut peer).await,
                json!({"realtimeInput":{"activityStart":{}}})
            );
            for _ in 0..3 {
                let chunk = next(&mut peer).await;
                let audio = &chunk["realtimeInput"]["audio"];
                assert_eq!(audio["mimeType"], "audio/pcm;rate=16000");
                let data = STANDARD.decode(audio["data"].as_str().unwrap()).unwrap();
                assert_eq!(data, vec![0; 3200]);
            }
            assert_eq!(
                next(&mut peer).await,
                json!({"realtimeInput":{"activityEnd":{}}})
            );
            send(
                &mut peer,
                json!({"error":{"code":429,"message":"fictional secret"}}),
            )
            .await;
        }
    );
    assert_eq!(result.err(), Some(LIMIT));
}

#[tokio::test]
async fn rejects_interrupted_and_unplayable_turns() {
    for content in [
        json!({"waitingForInput":true,"interrupted":true}),
        json!({"waitingForInput":true,"interactionStatus":"IN_PROGRESS"}),
        json!({"waitingForInput":true,"modelTurn":{"parts":[{"inlineData":{"mimeType":"audio/pcm","data":"AAA="}}]}}),
        json!({"interrupted":true,"modelTurn":{"parts":[{"inlineData":{"mimeType":"audio/pcm","data":"AAA="}}]}}),
        json!({"turnComplete":true}),
        json!({"modelTurn":{"parts":[{"inlineData":{"mimeType":"audio/pcm;rate=8000","data":"AAA="}}]}}),
        json!({"modelTurn":{"parts":[{"inlineData":{"mimeType":"audio/pcm","data":"!"}}]}}),
    ] {
        let (mut client, mut peer) = session().await;
        let mut output = Output::test();
        let (result, ()) =
            tokio::join!(client.respond(Input::Text("Jeudi?"), &mut output), async {
                let text = next(&mut peer).await;
                assert_eq!(
                    text["clientContent"]["turns"][0]["parts"][0]["text"],
                    "Jeudi?"
                );
                send(&mut peer, json!({"serverContent":content})).await;
            });
        assert_eq!(result.err(), Some(INVALID));
        assert_eq!(output.audio_bytes, 0);
    }
}

#[tokio::test]
async fn waits_for_another_manual_turn_on_the_same_connection() {
    let (mut client, mut peer) = session().await;
    let recording = vec![0.0; 1_600];
    for waiting in [true, false] {
        let mut output = Output::test();
        let (result, ()) = tokio::join!(
            client.respond(Input::Audio(&recording), &mut output),
            async {
                assert_eq!(
                    next(&mut peer).await["realtimeInput"]["activityStart"],
                    json!({})
                );
                assert!(next(&mut peer).await["realtimeInput"]["audio"].is_object());
                assert_eq!(
                    next(&mut peer).await["realtimeInput"]["activityEnd"],
                    json!({})
                );
                let content = if waiting {
                    json!({"waitingForInput":true})
                } else {
                    json!({
                        "modelTurn":{"parts":[{"inlineData":{"mimeType":"audio/pcm","data":"AAA="}}]},
                        "outputTranscription":{"text":"Jeudi."},
                        "turnComplete":true
                    })
                };
                send(&mut peer, json!({"serverContent":content})).await;
            }
        );
        let reply = result.unwrap();
        if waiting {
            assert!(reply.text.is_empty());
            assert_eq!(reply.cost_usd, None);
            assert_eq!(output.audio_bytes, 0);
        } else {
            assert_eq!(reply.text, "Jeudi.");
            assert_eq!(output.audio_bytes, 2);
        }
    }
}

#[tokio::test]
async fn waiting_cannot_replace_an_opening_or_finish_a_partial_reply() {
    for opening in [true, false] {
        let (mut client, mut peer) = session().await;
        let mut output = Output::test();
        let input = if opening {
            Input::Opening
        } else {
            Input::Text("Jeudi?")
        };
        let (result, ()) = tokio::join!(client.respond(input, &mut output), async {
            next(&mut peer).await;
            if !opening {
                send(
                    &mut peer,
                    json!({"serverContent":{"outputTranscription":{"text":"Oui"}}}),
                )
                .await;
            }
            send(&mut peer, json!({"serverContent":{"waitingForInput":true}})).await;
        });
        assert_eq!(result.err(), Some(INVALID));
    }
}
