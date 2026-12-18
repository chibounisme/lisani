use super::{BUSY, Pending, SharedStudio, lock};
use crate::{
    audio::Take,
    capture::{self, Recording},
    model,
    speech::{Caption, Recognizer},
};
use tauri::{Manager, State};

#[tauri::command]
pub fn microphone_access() -> &'static str {
    #[cfg(target_os = "macos")]
    {
        capture::permission::access()
    }
    #[cfg(not(target_os = "macos"))]
    {
        "unknown"
    }
}

#[tauri::command]
pub async fn request_microphone_access() -> Result<&'static str, &'static str> {
    #[cfg(target_os = "macos")]
    {
        tauri::async_runtime::spawn_blocking(capture::permission::request)
            .await
            .map_err(|_| "Couldn’t request microphone access.")?
    }
    #[cfg(not(target_os = "macos"))]
    Ok(microphone_access())
}

#[tauri::command]
pub async fn open_microphone_settings() -> Result<(), &'static str> {
    #[cfg(any(target_os = "macos", windows))]
    {
        if cfg!(feature = "smoke") {
            return Ok(());
        }
        #[cfg(target_os = "macos")]
        let page = "x-apple.systempreferences:com.apple.settings.PrivacySecurity.extension?Privacy_Microphone";
        #[cfg(windows)]
        let page = "ms-settings:privacy-microphone";
        tauri::async_runtime::spawn_blocking(move || open::that(page))
            .await
            .ok()
            .and_then(Result::ok)
            .ok_or("Couldn’t open your microphone settings.")
    }
    #[cfg(not(any(target_os = "macos", windows)))]
    Err("Check your microphone in your sound settings.")
}

#[tauri::command]
pub async fn microphones() -> Result<Vec<capture::Input>, &'static str> {
    capture::inputs()
}

#[tauri::command]
pub async fn start_recording<R: tauri::Runtime>(
    app: tauri::AppHandle<R>,
    state: State<'_, SharedStudio>,
    device_id: Option<String>,
) -> Result<String, &'static str> {
    let id = {
        let mut studio = lock(&state)?;
        if studio.conversation.is_none() {
            return Err("Start an AI conversation before recording.");
        }
        studio.prepare_capture()?;
        studio.recording_id
    };
    capture_input(app, state, device_id, id).await
}

pub(super) async fn capture_input<R: tauri::Runtime>(
    app: tauri::AppHandle<R>,
    state: State<'_, SharedStudio>,
    device_id: Option<String>,
    id: u32,
) -> Result<String, &'static str> {
    crate::breath::dismiss(&app);
    let prepared = tauri::async_runtime::spawn_blocking(move || {
        Recording::prepare(device_id, || {
            lock(&app.state::<SharedStudio>())?.check_opening(id)
        })
    })
    .await;
    let (meter, name) = {
        let mut studio = lock(&state)?;
        studio.check_opening(id)?;
        activate(
            &mut studio,
            prepared.unwrap_or(Err("Could not start recording.")),
        )?
    };
    let ready = tauri::async_runtime::spawn_blocking(move || meter.wait_for_audio()).await;
    let mut studio = lock(&state)?;
    studio.check_opening(id)?;
    studio.pending = None;
    let result = ready.unwrap_or(Err("Could not start recording."));
    if result.is_err() {
        studio.end_capture();
    }
    result.map(|_| name)
}

// The stream must be started and owned under the same lock that clears a practice.
fn activate(
    studio: &mut super::Studio,
    prepared: Result<Recording, &'static str>,
) -> Result<(std::sync::Arc<capture::Meter>, String), &'static str> {
    studio.pending = None;
    let recording = prepared?;
    let meter = recording.start()?;
    let name = recording.device_name.clone();
    studio.recording = Some(recording);
    studio.pending = Some(Pending::Opening);
    Ok((meter, name))
}

#[tauri::command]
pub fn meter(state: State<'_, SharedStudio>) -> Result<capture::Status, &'static str> {
    let studio = lock(&state)?;
    studio
        .recording
        .as_ref()
        .ok_or("Microphone is off.")?
        .meter
        .status(studio.recording_id)
}

pub(crate) fn current(
    state: &SharedStudio,
    recording_id: u32,
) -> Result<std::sync::Arc<capture::Meter>, &'static str> {
    let studio = lock(state)?;
    let recording = studio
        .recording
        .as_ref()
        .filter(|_| studio.recording_id == recording_id && studio.pending.is_none())
        .ok_or("This recording has ended.")?;
    Ok(recording.meter.clone())
}

#[tauri::command]
pub async fn live_transcript(
    app: tauri::AppHandle,
    recording_id: u32,
) -> Result<Caption, &'static str> {
    let studio = app.state::<SharedStudio>();
    let meter = current(&studio, recording_id)?;
    let engine = app.state::<Recognizer>().inner().clone();
    let result = match model::path(&app) {
        Ok(path) => tauri::async_runtime::spawn_blocking(move || meter.caption(&engine, &path))
            .await
            .unwrap_or(Err(
                "Live words unavailable. Finish to review this recording.",
            )),
        Err(error) => Err(error),
    };
    current(&studio, recording_id)?;
    result
}

#[tauri::command]
pub async fn cancel_recording(state: State<'_, SharedStudio>) -> Result<(), &'static str> {
    let mut studio = lock(&state)?;
    if studio.pending == Some(Pending::Opening) && studio.conversation.is_some() {
        studio.pending = None;
        studio.end_capture();
        return Ok(());
    }
    if studio.pending.is_some() {
        return Err(BUSY);
    }
    studio.end_capture().ok_or("There’s no active recording.")?;
    Ok(())
}

#[tauri::command]
pub async fn finish_recording(state: State<'_, SharedStudio>) -> Result<Take, &'static str> {
    let (recording, session) = {
        let mut studio = lock(&state)?;
        if studio.pending.is_some() {
            return Err(BUSY);
        }
        let recording = studio.end_capture().ok_or("There’s no active recording.")?;
        studio.pending = Some(Pending::Finishing);
        (recording, studio.session.clone())
    };
    let finished = tauri::async_runtime::spawn_blocking(move || recording.finish()).await;
    let mut studio = lock(&state)?;
    session.check()?;
    studio.pending = None;
    let take = studio.insert(finished.map_err(|_| "Can’t finish recording.")??)?;
    if let Some(conversation) = studio.conversation.as_mut() {
        conversation.recording = Some(take.id);
    }
    Ok(take)
}

#[cfg(all(target_os = "macos", feature = "smoke"))]
#[tokio::test]
async fn permission_is_only_granted_after_a_request() {
    assert_eq!(microphone_access(), "prompt");
    assert!(capture::verify_input(None, || true).is_err());
    assert_eq!(request_microphone_access().await, Ok("granted"));
    assert_eq!(microphone_access(), "granted");
    assert_eq!(
        capture::verify_input(None, || true).unwrap(),
        "lisani-fixture"
    );
    assert_eq!(
        capture::verify_input(Some("lisani-second"), || true).unwrap(),
        "lisani-second"
    );
    assert!(capture::verify_input(Some("lisani-missing"), || true).is_err());
}

#[cfg(not(target_os = "macos"))]
#[tokio::test]
async fn requesting_access_cannot_assume_permission_when_the_host_cannot_check() {
    assert_eq!(request_microphone_access().await, Ok("unknown"));
    #[cfg(not(windows))]
    assert!(open_microphone_settings().await.is_err());
}

#[test]
fn only_the_pending_start_can_activate_or_clear_a_recording() {
    let mut studio = super::Studio::default();
    studio.begin().unwrap();
    studio.prepare_capture().unwrap();
    let first = studio.recording_id;
    assert!(studio.check_opening(first).is_ok());
    studio.pending = None;
    assert!(studio.check_opening(first).is_err());
    studio.prepare_capture().unwrap();
    assert!(studio.check_opening(first).is_err());
    assert!(studio.check_opening(studio.recording_id).is_ok());
    studio.pending = Some(Pending::Finishing);
    assert!(studio.check_opening(studio.recording_id).is_err());
}
