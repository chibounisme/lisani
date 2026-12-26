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
    check_tracks(sdp, camera, Description::Offer).map(|_| ())
}

enum Description {
    Offer,
    Answer,
}

fn check_tracks(sdp: &str, camera: bool, kind: Description) -> Result<bool, &'static str> {
    if sdp.len() > LIMIT || sdp.lines().next() != Some("v=0") || sdp.contains('\0') {
        return Err(INVALID);
    }
    let mut tracks = [0, 0, 0];
    let mut video = false;
    let mut rejected = false;
    let mut h264 = false;
    for line in sdp.lines() {
        let Some(media) = line.strip_prefix("m=") else {
            if video {
                rejected |= matches!(line, "a=inactive" | "a=sendonly")
                    && matches!(kind, Description::Answer);
                h264 |= line.starts_with("a=rtpmap:")
                    && line.to_ascii_uppercase().contains(" H264/90000");
            }
            continue;
        };
        let mut parts = media.split_ascii_whitespace();
        let index = match parts.next() {
            Some("audio") => 0,
            Some("application") => 1,
            Some("video") => 2,
            _ => return Err(INVALID),
        };
        video = index == 2;
        let port = parts
            .next()
            .ok_or(INVALID)?
            .parse::<u16>()
            .map_err(|_| INVALID)?;
        if port == 0 {
            // A declined optional video section preserves the original m-line order.
            // The existing audio connection remains usable without another request.
            if !video || matches!(kind, Description::Offer) {
                return Err(INVALID);
            }
            rejected = true;
        }
        tracks[index] += 1;
    }
    if tracks != [1, 1, usize::from(camera)] {
        return Err(INVALID);
    }
    if camera && !h264 && matches!(kind, Description::Offer) {
        return Err("This device can’t send H.264 video.");
    }
    Ok(camera && !rejected && h264)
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
                "input":[{"type":"message","role":"developer",
                          "content":[{"type":"input_text","text":config.greeting}]}],
                "delegation":{"type":"client"},
                "audio":{"output":{"voice":config.voice}},
                "instructions":config.instructions,
            }
        }))
        .build()
        .map_err(|_| PREPARE)
}

async fn answer(
    mut response: reqwest::Response,
    camera: bool,
) -> Result<(String, bool), &'static str> {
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
    let video = check_tracks(sdp, camera, Description::Answer)?;
    Ok((sdp.into(), video))
}

pub(super) async fn request(
    app: &AppHandle,
    config: &Config,
    sdp: &str,
    camera: bool,
) -> Result<(String, bool), &'static str> {
    let secret = openai::conversation_key(app, config.revision, true)?;
    if cfg!(feature = "smoke") {
        return Ok(("lisani-smoke".into(), camera));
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
mod tests;
