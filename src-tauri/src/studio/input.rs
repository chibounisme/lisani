use super::{BUSY, Pending, SharedStudio, lock};
use crate::capture::{self, Recording};
use tauri::{Manager, State};

mod live;
pub use live::*;

mod access;
pub use access::*;

#[tauri::command]
pub async fn start_recording<R: tauri::Runtime>(
    app: tauri::AppHandle<R>,
    state: State<'_, SharedStudio>,
    device_id: Option<String>,
    live_id: u32,
) -> Result<String, &'static str> {
    let id = {
        let mut studio = lock(&state)?;
        let partner = studio
            .conversation
            .as_ref()
            .ok_or("Start an AI conversation before recording.")?;
        if live_id != partner.id {
            return Err("This conversation has ended.");
        }
        studio.prepare_capture()?;
        studio.recording_id
    };
    capture_input(app, state, device_id, id, true).await
}

pub(super) async fn capture_input<R: tauri::Runtime>(
    app: tauri::AppHandle<R>,
    state: State<'_, SharedStudio>,
    device_id: Option<String>,
    id: u32,
    live: bool,
) -> Result<String, &'static str> {
    let handle = app.clone();
    let prepared = tauri::async_runtime::spawn_blocking(move || {
        Recording::prepare(device_id, live, || {
            lock(&handle.state::<SharedStudio>())?.check_opening(id)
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
    } else {
        super::watchdog::start(&mut studio, app, live);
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
pub fn meter(
    state: State<'_, SharedStudio>,
    live_id: Option<u32>,
    recording_id: Option<u32>,
    confirmed: Option<bool>,
    playback: Option<Vec<capture::Playback>>,
) -> Result<capture::Status, &'static str> {
    let mut studio = lock(&state)?;
    if let (Some(call), Some(recording), Some(true)) = (live_id, recording_id, confirmed) {
        return live::poll(&mut studio, call, recording, playback);
    }
    if live_id.is_some() || recording_id.is_some() || confirmed.is_some() || playback.is_some() {
        return Err("This recording has ended.");
    }
    if studio.conversation.is_none() && studio.watchdog.is_some() {
        super::takes::renew(&mut studio)?;
    }
    studio
        .recording
        .as_ref()
        .ok_or("Microphone is off.")?
        .meter
        .status(studio.recording_id)
}

#[tauri::command]
pub async fn cancel_recording(state: State<'_, SharedStudio>) -> Result<(), &'static str> {
    let mut studio = lock(&state)?;
    if studio.pending == Some(Pending::Opening)
        && (studio.conversation.is_some() || studio.private_take == Some(studio.recording_id))
    {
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
