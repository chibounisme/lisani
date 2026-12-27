use super::*;

const AUDIO: &str = "v=0\r\nm=audio 9 UDP/TLS/RTP/SAVPF 111\r\nm=application 9 UDP/DTLS/SCTP webrtc-datachannel\r\n";

#[test]
fn offers_require_one_audio_track_and_only_requested_video() {
    let video = format!("{AUDIO}m=video 9 UDP/TLS/RTP/SAVPF 96\r\na=rtpmap:96 H264/90000\r\n");
    assert!(validate_sdp(&video, true).is_ok());
    assert!(validate_sdp(AUDIO, false).is_ok());
    assert!(validate_sdp(&video, false).is_err());
    assert!(validate_sdp(AUDIO, true).is_err());
    assert!(validate_sdp(&video.replace("H264", "VP8"), true).is_err());
    assert!(validate_sdp(&video.replace("video 9", "video 0"), true).is_err());
    let misplaced = format!(
        "{}a=rtpmap:96 H264/90000\r\nm=video 9 UDP/TLS/RTP/SAVPF 96\r\n",
        AUDIO
    );
    assert!(validate_sdp(&misplaced, true).is_err());
    assert!(validate_sdp(&format!("{AUDIO}{AUDIO}"), false).is_err());
    assert!(validate_sdp(&AUDIO.replace("audio 9", "audio 0"), false).is_err());
    assert!(validate_sdp("v=0\r\n", false).is_err());
    assert!(validate_sdp(&"x".repeat(LIMIT + 1), false).is_err());
}

#[test]
fn one_native_key_and_only_client_delegation() {
    let config = Config {
        voice: "marin".into(),
        greeting: "Greet the caller.".into(),
        instructions: "Open when asked.".into(),
        revision: 2,
    };
    let request = offer(&client().unwrap(), "fictional", &config, AUDIO).unwrap();
    assert_eq!(request.method(), reqwest::Method::POST);
    assert_eq!(
        request.url().as_str(),
        "https://api.openai.com/v1/live/sessions"
    );
    assert_eq!(request.headers()["authorization"], "Bearer fictional");
    let body: Value = serde_json::from_slice(request.body().unwrap().as_bytes().unwrap()).unwrap();
    assert_eq!(
        body,
        json!({
            "transport":{"type":"webrtc","sdp":AUDIO},
            "session":{"model":"gpt-live-1.2","store":false,
                "delegation":{"type":"client"},"audio":{"output":{"voice":"marin"}},
                "speech_eagerness":"low",
                "input":[{"type":"message","role":"developer",
                          "content":[{"type":"input_text","text":"Greet the caller."}]}],
                "instructions":"Open when asked."}
        })
    );
}

#[tokio::test]
async fn only_the_webrtc_answer_reaches_the_webview() {
    let response = |status, body| {
        reqwest::Response::from(
            tauri::http::Response::builder()
                .status(status)
                .body(body)
                .unwrap(),
        )
    };
    let valid = json!({"session":{"id":"never-forward"},"transport":{"type":"webrtc","sdp":AUDIO}})
        .to_string();
    assert_eq!(
        answer(response(201, valid.clone()), false).await,
        Ok((AUDIO.into(), false))
    );
    assert_eq!(answer(response(201, valid), true).await, Err(INVALID));
    for (port, direction, codec, accepted) in [
        (9, "recvonly", "H264", true),
        (9, "inactive", "H264", false),
        (0, "recvonly", "H264", false),
        (9, "recvonly", "VP8", false),
        (9, "sendonly", "H264", false),
    ] {
        let sdp = format!(
            "{AUDIO}m=video {port} UDP/TLS/RTP/SAVPF 96\r\na=rtpmap:96 {codec}/90000\r\na={direction}\r\n"
        );
        let body = json!({"transport":{"type":"webrtc","sdp":sdp}}).to_string();
        assert_eq!(answer(response(201, body), true).await, Ok((sdp, accepted)));
    }
    for (status, expected) in [
        (301, "error.startLive"),
        (400, "error.startLive"),
        (401, "error.rejectedKey"),
        (402, "error.checkBalance"),
        (403, "error.modelAccess"),
        (404, "error.modelAccess"),
        (429, "error.checkBalance"),
        (500, "error.startLive"),
    ] {
        let error = answer(response(status, "private text".to_string()), false)
            .await
            .unwrap_err();
        assert_eq!(error, expected, "HTTP {status}");
    }
    for invalid in [
        "{}".to_string(),
        "x".repeat(LIMIT + 1),
        json!({"transport":{"type":"webrtc","sdp":"unexpected"}}).to_string(),
    ] {
        assert_eq!(answer(response(201, invalid), false).await, Err(INVALID));
    }
}
