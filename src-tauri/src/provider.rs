use crate::{audio::Clip, openai, studio, wav};
use std::{path::Path, sync::atomic::Ordering, time::Duration};
use tauri::Manager;

const INACTIVE: &str = "Start the transcription helper on this device, then try again.";
const FAILED: &str =
    "Couldn’t get a transcript. The request may have reached OpenAI. Check usage before retrying.";
const LARGE: &str = "Choose a shorter recording. The WAV must be at most 25 MB.";

fn prepare(clip: &Clip, duration_ms: usize, confirmed: bool) -> Result<Vec<u8>, &'static str> {
    if !confirmed
        || clip.cancelled.load(Ordering::Acquire)
        || clip.interrupted
        || clip.duration_ms() != duration_ms
    {
        return Err("Check the selected recording and confirm before sending.");
    }
    if clip.samples.len() > (25_000_000 - 44) / 2 {
        return Err(LARGE);
    }
    wav::as_wav(&clip.samples)
}

#[cfg(unix)]
fn endpoint(socket: &Path) -> Result<reqwest::ClientBuilder, &'static str> {
    use std::os::unix::fs::{FileTypeExt, MetadataExt};
    let parent = socket
        .parent()
        .ok_or(INACTIVE)?
        .symlink_metadata()
        .map_err(|_| INACTIVE)?;
    let file = socket.symlink_metadata().map_err(|_| INACTIVE)?;
    if !parent.is_dir()
        || parent.mode() & 0o077 != 0
        || !file.file_type().is_socket()
        || file.uid() != parent.uid()
    {
        return Err(INACTIVE);
    }
    Ok(reqwest::Client::builder().unix_socket(socket.to_owned()))
}

#[cfg(windows)]
mod pipe;

async fn send(socket: &Path, audio: Vec<u8>, clip: &Clip) -> Result<String, &'static str> {
    #[cfg(unix)]
    let client = endpoint(socket)?;
    #[cfg(windows)]
    let (client, session) = pipe::endpoint(socket)?;

    let client = client
        .no_proxy()
        .redirect(reqwest::redirect::Policy::none())
        .retry(reqwest::retry::never())
        .timeout(Duration::from_secs(130))
        .build()
        .map_err(|_| INACTIVE)?;
    #[cfg(windows)]
    pipe::verify(&client, &session).await?;
    if clip.cancelled.load(Ordering::Acquire) {
        return Err("This recording was discarded before sending.");
    }
    let post = client.post("http://localhost/transcribe");
    #[cfg(windows)]
    let post = post.header("X-Lisani-Session", session);
    let response = post
        .header("Content-Type", "audio/wav")
        .header("X-Lisani-Consent", "send")
        .body(audio)
        .send()
        .await
        .map_err(|_| FAILED)?;
    read_transcript(response, clip).await
}

async fn read_transcript(
    mut response: reqwest::Response,
    clip: &Clip,
) -> Result<String, &'static str> {
    match response.status().as_u16() {
        200 => {}
        401 | 403 => {
            return Err("The request was denied. Check the key and permissions in the helper.");
        }
        409 => return Err("The helper is already transcribing a recording."),
        429 => return Err("Check your OpenAI billing or request limits before trying again."),
        _ => return Err(FAILED),
    }
    let mut bytes = Vec::new();
    while let Some(chunk) = response.chunk().await.map_err(|_| FAILED)? {
        if bytes.len() + chunk.len() > 64_000 {
            return Err(FAILED);
        }
        bytes.extend_from_slice(&chunk);
    }
    if clip.cancelled.load(Ordering::Acquire) {
        return Err("This recording was discarded.");
    }
    String::from_utf8(bytes)
        .ok()
        .filter(|text| !text.trim().is_empty())
        .ok_or(FAILED)
}

#[derive(serde::Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub enum Route {
    Key(u32),
    Helper,
}

#[tauri::command]
pub async fn request_transcript(
    app: tauri::AppHandle,
    id: u32,
    duration_ms: usize,
    confirmed: bool,
    via: Route,
) -> Result<String, &'static str> {
    let clip = {
        let shared = app.state::<studio::SharedStudio>();
        let studio = studio::lock(&shared)?;
        if !studio.in_practice {
            return Err("Choose an answer from this practice.");
        }
        studio.clip(id)?
    };
    let selected = clip.clone();
    let audio =
        tauri::async_runtime::spawn_blocking(move || prepare(&selected, duration_ms, confirmed))
            .await
            .map_err(|_| FAILED)??;
    if let Route::Key(revision) = via {
        let credentials = app.state::<openai::Credentials>();
        return openai::transcribe(&credentials, revision, confirmed, &clip, audio).await;
    }
    let path = app
        .path()
        .app_local_data_dir()
        .map_err(|_| INACTIVE)?
        .join("Provider/transcribe.sock");
    send(&path, audio, &clip).await
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::audio::RATE;

    #[test]
    #[ignore = "requires the isolated local socket from npm run test:provider"]
    fn provider_socket_roundtrip() {
        let path = std::env::var_os("LISANI_TEST_SOCKET").unwrap();
        let clip = Clip::from_input(vec![0.0; RATE], RATE, false).unwrap();
        let wav = prepare(&clip, 1000, true).unwrap();
        let response =
            tauri::async_runtime::block_on(send(Path::new(&path), wav.clone(), &clip)).unwrap();
        assert_eq!(response, "Keep the date.");
        clip.cancelled.store(true, Ordering::Release);
        assert_eq!(
            tauri::async_runtime::block_on(send(Path::new(&path), wav, &clip)),
            Err("This recording was discarded before sending.")
        );
    }

    #[test]
    fn a_late_helper_reply_cannot_return_text_for_a_discarded_take() {
        let clip = Clip::from_input(vec![0.0; RATE], RATE, false).unwrap();
        let response =
            reqwest::Response::from(tauri::http::Response::new(b"Keep the date.".to_vec()));
        let pending = read_transcript(response, &clip);
        clip.cancelled.store(true, Ordering::Release);
        assert_eq!(
            tauri::async_runtime::block_on(pending),
            Err("This recording was discarded.")
        );
    }

    #[test]
    fn missing_key_revision_never_selects_the_helper() {
        use serde_json::{from_value, json};
        assert!(matches!(from_value(json!("helper")), Ok(Route::Helper)));
        assert!(matches!(from_value(json!({"key": 3})), Ok(Route::Key(3))));
        for invalid in [
            json!(null),
            json!({}),
            json!({"key":null}),
            json!({"key":5, "helper":true}),
            json!("key"),
        ] {
            assert!(from_value::<Route>(invalid).is_err());
        }
    }

    #[test]
    fn preview_must_match_the_approved_take() {
        let mut clip = Clip::from_input(vec![0.1; RATE], RATE, false).unwrap();
        assert!(prepare(&clip, 1_000, false).is_err());
        assert!(prepare(&clip, 2_000, true).is_err());
        let data = prepare(&clip, 1_000, true).unwrap();
        assert_eq!(data.len(), 32_044);
        assert_eq!(wav::from_wav(&data).unwrap().duration_ms(), 1_000);
        clip.interrupted = true;
        assert!(prepare(&clip, 1_000, true).is_err());
        clip.interrupted = false;
        clip.cancelled.store(true, Ordering::Release);
        assert!(prepare(&clip, 1_000, true).is_err());
    }
}
