use super::{BUSY, SharedStudio, lock};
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
pub async fn microphones() -> Result<Vec<capture::Input>, &'static str> {
    capture::inputs()
}

#[tauri::command]
pub async fn start_recording(
    state: State<'_, SharedStudio>,
    device_id: Option<String>,
) -> Result<String, &'static str> {
    let session = lock(&state)?.prepare_capture()?;
    let prepared =
        tauri::async_runtime::spawn_blocking(move || Recording::prepare(device_id)).await;
    let (meter, name) = {
        let mut studio = lock(&state)?;
        session.check()?;
        studio.pending = false;
        let recording = prepared.map_err(|_| "Could not start recording.")??;
        // The stream must be started and owned under the same lock that clears a practice.
        let meter = recording.start()?;
        let name = recording.device_name.clone();
        studio.recording = Some(recording);
        studio.pending = true;
        (meter, name)
    };
    let ready = tauri::async_runtime::spawn_blocking(move || meter.wait_for_audio()).await;
    let mut studio = lock(&state)?;
    session.check()?;
    studio.pending = false;
    let result = ready.unwrap_or(Err("Could not start recording."));
    if result.is_err() {
        studio.end_capture();
    }
    result.map(|_| name)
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

fn current(
    state: &SharedStudio,
    recording_id: u32,
) -> Result<std::sync::Arc<capture::Meter>, &'static str> {
    let studio = lock(state)?;
    let recording = studio
        .recording
        .as_ref()
        .filter(|_| studio.recording_id == recording_id && !studio.pending)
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
    let path = model::path(&app)?;
    let result = tauri::async_runtime::spawn_blocking(move || meter.caption(&engine, &path))
        .await
        .map_err(|_| "Live words unavailable. Finish to review this recording.")?;
    current(&studio, recording_id)?;
    result
}

#[tauri::command]
pub async fn cancel_recording(state: State<'_, SharedStudio>) -> Result<(), &'static str> {
    let mut studio = lock(&state)?;
    if studio.pending {
        return Err(BUSY);
    }
    studio.end_capture().ok_or("There’s no active recording.")?;
    Ok(())
}

#[tauri::command]
pub async fn finish_recording(state: State<'_, SharedStudio>) -> Result<Take, &'static str> {
    let (recording, session) = {
        let mut studio = lock(&state)?;
        if studio.pending {
            return Err(BUSY);
        }
        let recording = studio.end_capture().ok_or("There’s no active recording.")?;
        studio.pending = true;
        (recording, studio.session.clone())
    };
    let finished = tauri::async_runtime::spawn_blocking(move || recording.finish()).await;
    let mut studio = lock(&state)?;
    session.check()?;
    studio.pending = false;
    studio.insert(finished.map_err(|_| "Can’t finish recording.")??)
}
