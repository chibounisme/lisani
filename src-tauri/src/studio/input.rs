use super::{BUSY, SharedStudio, lock};
use crate::{
    audio::Take,
    capture::{self, Recording},
};
use tauri::State;

#[tauri::command]
pub async fn microphones() -> Result<Vec<capture::Input>, &'static str> {
    capture::inputs()
}

#[tauri::command]
pub async fn start_recording(
    state: State<'_, SharedStudio>,
    device_id: Option<String>,
) -> Result<(), &'static str> {
    let session = lock(&state)?.prepare_capture()?;
    let prepared =
        tauri::async_runtime::spawn_blocking(move || Recording::prepare(device_id)).await;
    let meter = {
        let mut studio = lock(&state)?;
        session.check()?;
        studio.pending = false;
        let recording = prepared.map_err(|_| "Could not start recording.")??;
        // The stream must be started and owned under the same lock that clears a practice.
        let meter = recording.start()?;
        studio.recording = Some(recording);
        studio.pending = true;
        meter
    };
    let ready = tauri::async_runtime::spawn_blocking(move || meter.wait_for_audio()).await;
    let mut studio = lock(&state)?;
    session.check()?;
    studio.pending = false;
    let result = ready.unwrap_or(Err("Could not start recording."));
    if result.is_err() {
        studio.recording = None;
    }
    result
}

#[tauri::command]
pub fn meter(state: State<'_, SharedStudio>) -> Result<capture::Status, &'static str> {
    Ok(lock(&state)?
        .recording
        .as_ref()
        .ok_or("Microphone is off.")?
        .status())
}

#[tauri::command]
pub async fn finish_recording(state: State<'_, SharedStudio>) -> Result<Take, &'static str> {
    let (recording, session) = {
        let mut studio = lock(&state)?;
        if studio.pending {
            return Err(BUSY);
        }
        let recording = studio
            .recording
            .take()
            .ok_or("There’s no active recording.")?;
        studio.pending = true;
        (recording, studio.session.clone())
    };
    let finished = tauri::async_runtime::spawn_blocking(move || recording.finish()).await;
    let mut studio = lock(&state)?;
    session.check()?;
    studio.pending = false;
    studio.insert(finished.map_err(|_| "Can’t finish recording.")??)
}
