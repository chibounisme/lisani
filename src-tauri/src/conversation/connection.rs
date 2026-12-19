use super::{Config, MODEL};
use crate::openai;
use reqwest::Client;
use serde_json::{Value, json};
use std::time::Duration;
use tauri::AppHandle;

const OPENAI: &str = "https://api.openai.com/v1/live/sessions";
const PREPARE: &str = "Couldn’t prepare the request. Check your connection settings.";
const FAILED: &str =
    "Couldn’t start GPT Live. Check your connection and OpenAI usage before retrying.";
const INVALID: &str = "This device couldn’t establish a GPT Live connection.";
const LIMIT: usize = 256 * 1024;

pub(super) fn validate_sdp(sdp: &str, camera: bool) -> Result<(), &'static str> {
    if sdp.len() > LIMIT || sdp.lines().next() != Some("v=0") || sdp.contains('\0') {
        return Err(INVALID);
    }
    let mut tracks = [0, 0, 0];
    for media in sdp.lines().filter_map(|line| line.strip_prefix("m=")) {
        let mut parts = media.split_ascii_whitespace();
        let index = match parts.next() {
            Some("audio") => 0,
            Some("application") => 1,
            Some("video") => 2,
            _ => return Err(INVALID),
        };
        if matches!(parts.next(), None | Some("0")) {
            return Err(INVALID);
        }
        tracks[index] += 1;
    }
    if tracks != [1, 1, usize::from(camera)] {
        return Err(INVALID);
    }
    if camera
        && !sdp.lines().any(|line| {
            line.starts_with("a=rtpmap:") && line.to_ascii_uppercase().contains(" H264/90000")
        })
    {
        return Err("H.264 video is unavailable. Turn off the camera and try again.");
    }
    Ok(())
}

fn client() -> Result<Client, &'static str> {
    Client::builder()
        .https_only(true)
        .no_proxy()
        .redirect(reqwest::redirect::Policy::none())
        .retry(reqwest::retry::never())
        .connect_timeout(Duration::from_secs(8))
        .timeout(Duration::from_secs(30))
        .build()
        .map_err(|_| PREPARE)
}

fn offer(
    client: &Client,
    key: &str,
    config: &Config,
    sdp: &str,
) -> Result<reqwest::Request, &'static str> {
    // Never let a webview supply a URL, model, tool, backend delegation or storage policy.
    client
        .post(OPENAI)
        .bearer_auth(key)
        .json(&json!({
            "transport": {"type": "webrtc","sdp": sdp},
            "session": {
                "model":MODEL,
                "store":false,
                "speech_eagerness":"low",
                "delegation":{"type":"client"},
                "audio":{"output":{"voice":config.voice}},
                "instructions":config.instructions,
            }
        }))
        .build()
        .map_err(|_| PREPARE)
}

async fn answer(mut response: reqwest::Response, camera: bool) -> Result<String, &'static str> {
    match response.status().as_u16() {
        201 => (),
        401 => return Err("OpenAI rejected the key. Check your key in Settings."),
        402 | 429 => return Err("Check your OpenAI balance and request limits before retrying."),
        403 | 404 => return Err("Check that your OpenAI project has access to this model."),
        _ => return Err(FAILED),
    }
    let mut bytes = Vec::new();
    while let Some(chunk) = response.chunk().await.map_err(|_| FAILED)? {
        if bytes.len() + chunk.len() > LIMIT {
            return Err(INVALID);
        }
        bytes.extend_from_slice(&chunk);
    }
    let data: Value = serde_json::from_slice(&bytes).map_err(|_| INVALID)?;
    if data["transport"]["type"] != "webrtc" {
        return Err(INVALID);
    }
    let sdp = data["transport"]["sdp"].as_str().ok_or(INVALID)?;
    validate_sdp(sdp, camera)?;
    // A rejected video transceiver must not be reported as shared video.
    let mut video = false;
    for line in sdp.lines() {
        if line.starts_with("m=") {
            video = line.starts_with("m=video ");
        } else if video && matches!(line, "a=inactive" | "a=sendonly") {
            return Err(INVALID);
        }
    }
    Ok(sdp.into())
}

pub(super) async fn request(
    app: &AppHandle,
    config: &Config,
    sdp: &str,
    camera: bool,
) -> Result<String, &'static str> {
    let secret = openai::conversation_key(app, config.revision, true)?;
    if cfg!(feature = "smoke") {
        return Ok("lisani-smoke".into());
    }
    let client = client()?;
    let request = offer(&client, secret.as_str(), config, sdp)?;
    let work = async { answer(client.execute(request).await.map_err(|_| FAILED)?, camera).await };
    tokio::pin!(work);
    let mut interval = tokio::time::interval(Duration::from_millis(80));
    loop {
        tokio::select! {
            biased;
            _ = interval.tick() => openai::check_conversation_key(app, config.revision)?,
            result = &mut work => return result,
        }
    }
}

#[cfg(test)]
mod tests {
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
        assert!(validate_sdp(&format!("{AUDIO}{AUDIO}"), false).is_err());
        assert!(validate_sdp(&AUDIO.replace("audio 9", "audio 0"), false).is_err());
        assert!(validate_sdp("v=0\r\n", false).is_err());
        assert!(validate_sdp(&"x".repeat(LIMIT + 1), false).is_err());
    }

    #[test]
    fn one_native_key_and_only_client_delegation() {
        let config = Config {
            voice: "marin".into(),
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
        let body: Value =
            serde_json::from_slice(request.body().unwrap().as_bytes().unwrap()).unwrap();
        assert_eq!(
            body,
            json!({
                "transport":{"type":"webrtc","sdp":AUDIO},
                "session":{"model":"gpt-live-1.2","store":false,"speech_eagerness":"low",
                    "delegation":{"type":"client"},"audio":{"output":{"voice":"marin"}},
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
        let valid =
            json!({"session":{"id":"never-forward"},"transport":{"type":"webrtc","sdp":AUDIO}})
                .to_string();
        assert_eq!(
            answer(response(201, valid.clone()), false).await,
            Ok(AUDIO.into())
        );
        assert_eq!(answer(response(201, valid), true).await, Err(INVALID));
        let rejected = format!(
            "{AUDIO}m=video 9 UDP/TLS/RTP/SAVPF 96\r\na=rtpmap:96 H264/90000\r\na=inactive\r\n"
        );
        let declined = json!({"transport":{"type":"webrtc","sdp":rejected}}).to_string();
        assert_eq!(answer(response(201, declined), true).await, Err(INVALID));
        for status in [301, 400, 401, 403, 429, 500] {
            let error = answer(response(status, "private text".to_string()), false)
                .await
                .unwrap_err();
            assert!(!error.contains("private"));
        }
        for invalid in [
            "{}".to_string(),
            "x".repeat(LIMIT + 1),
            json!({"transport":{"type":"webrtc","sdp":"unexpected"}}).to_string(),
        ] {
            assert_eq!(answer(response(201, invalid), false).await, Err(INVALID));
        }
    }
}
