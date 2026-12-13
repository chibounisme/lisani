use super::*;
use tauri::http;

#[tokio::test]
async fn unrecognized_services_fail_before_a_reply_is_submitted() {
    let kokoro = Engine::Kokoro;
    let pocket = Engine::Pocket;
    assert_eq!(kokoro.probe(), "http://127.0.0.1:8880/v1/audio/voices");
    assert_eq!(pocket.probe(), "http://127.0.0.1:8000/");
    for engine in [kokoro, pocket] {
        for body in [
            "",
            "OK",
            r#"{"status":"healthy"}"#,
            r#"{"voices":["unknown"]}"#,
        ] {
            assert!(
                engine
                    .check(http::Response::new(body).into())
                    .await
                    .is_err()
            );
        }
        let oversized = http::Response::new("a".repeat(65_537));
        assert!(engine.check(oversized.into()).await.is_err());
    }
    assert!(kokoro.recognizes(br#"{"voices":[{"id":"af_heart"}]}"#));
    assert!(kokoro.recognizes(br#"{"voices":["af_heart"]}"#));
    assert!(pocket.recognizes(b"<title>Pocket TTS</title><form action='/tts'>"));
}

#[tokio::test]
async fn a_service_can_disappear_or_change_while_the_provider_replies() {
    let kokoro = r#"{"voices":["af_heart"]}"#;
    let pocket = "<title>Pocket TTS</title><form action='/tts'>";
    for (engine, ready, replacement) in [
        (Engine::Kokoro, kokoro, pocket),
        (Engine::Pocket, pocket, kokoro),
    ] {
        engine
            .check(http::Response::new(ready).into())
            .await
            .unwrap();
        let offline = http::Response::builder().status(503).body(ready).unwrap();
        for response in [offline, http::Response::new(replacement)] {
            assert_eq!(
                engine.check(response.into()).await,
                Err(engine.unavailable())
            );
        }
    }
}

#[tokio::test]
async fn only_the_reply_goes_to_the_expected_loopback_endpoint() {
    let client = Client::new();
    let reply = "How about Friday?";
    let request = Engine::Kokoro.request(&client, reply, 0.8).build().unwrap();
    assert_eq!(
        request.url().as_str(),
        "http://127.0.0.1:8880/v1/audio/speech"
    );
    assert!(!request.headers().contains_key("authorization"));
    let data: Value = serde_json::from_slice(request.body().unwrap().as_bytes().unwrap()).unwrap();
    assert_eq!(
        data,
        json!({
            "model":"kokoro","voice":"af_heart","input":reply,"speed":0.8_f32,
            "response_format":"pcm","stream":true,"return_download_link":false,
            "ssml":false,"allow_voice_tags":false
        })
    );
    let mut request = Engine::Pocket.request(&client, reply, 1.0).build().unwrap();
    assert_eq!(request.url().as_str(), "http://127.0.0.1:8000/tts");
    assert!(!request.headers().contains_key("authorization"));
    let body = http::Response::new(request.body_mut().take().unwrap());
    let bytes = Response::from(body).bytes().await.unwrap();
    let text = std::str::from_utf8(&bytes).unwrap();
    assert_eq!(text.matches("name=").count(), 1);
    assert!(text.contains("name=\"text\""));
    assert!(text.contains(reply));
}

#[tokio::test]
async fn reject_arbitrary_destinations_speeds_credentials_and_empty_requests() {
    for (voice, speed) in [
        ("http://example.test", 1.0),
        ("pocket", 0.8),
        ("kokoro", f32::NAN),
    ] {
        assert!(check_speaker(voice, speed).await.is_err());
    }
    for text in ["", " \t", "\0", "sk-fictional-key-1234", &"x".repeat(4097)] {
        let error = speak("pocket", text, 1.0, |_, _| panic!())
            .await
            .unwrap_err();
        assert!(error.contains("API keys"));
    }
}

#[tokio::test]
async fn wrong_content_and_redirects_never_reach_playback() {
    for (status, mime) in [(200, "text/html"), (302, "audio/pcm"), (403, "audio/pcm")] {
        let response = http::Response::builder()
            .status(status)
            .header("content-type", mime)
            .body("error")
            .unwrap();
        assert!(
            audio::play(Engine::Kokoro, response.into(), |_, _| panic!())
                .await
                .is_err()
        );
    }
    let response = http::Response::builder()
        .header("content-type", "audio/pcm")
        .body(vec![0; 2400])
        .unwrap();
    assert_eq!(
        audio::play(Engine::Kokoro, response.into(), |_, _| Err("stopped")).await,
        Err("stopped")
    );
}
