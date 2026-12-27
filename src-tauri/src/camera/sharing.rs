#[cfg(all(target_os = "macos", not(any(test, feature = "smoke"))))]
use super::macos;
use super::{Capture, Choice, UNAVAILABLE};
use crate::{
    conversation::Session,
    studio::{SharedStudio, Studio, lock},
};
use tauri::{State, ipc::InvokeResponseBody};

static DEVICE: tokio::sync::Mutex<()> = tokio::sync::Mutex::const_new(());

#[tauri::command]
pub async fn request_camera_permission(
    state: State<'_, SharedStudio>,
    id: u32,
    recording_id: u32,
    confirmed: bool,
) -> Result<&'static str, &'static str> {
    {
        let mut studio = lock(&state)?;
        if !confirmed
            || studio.recording_id != recording_id
            || !studio.continuous()
            || !matches!(
                Session::camera_choice(&mut studio, id),
                Some(Choice::Off(_))
            )
        {
            return Err(UNAVAILABLE);
        }
    }
    // The permission sheet can take focus and end this microphone recording.
    // Its result never starts a camera or revives the old recording.
    #[cfg(all(target_os = "macos", not(any(test, feature = "smoke"))))]
    return tauri::async_runtime::spawn_blocking(macos::request)
        .await
        .map_err(|_| UNAVAILABLE);
    #[cfg(any(test, feature = "smoke"))]
    return Ok("ready");
    #[cfg(all(not(target_os = "macos"), not(any(test, feature = "smoke"))))]
    return Err(UNAVAILABLE);
}

#[tauri::command]
pub async fn camera_access(
    state: State<'_, SharedStudio>,
    id: u32,
    recording_id: u32,
    attempt: u32,
    confirmed: bool,
) -> Result<bool, &'static str> {
    change(&state, id, recording_id, attempt, confirmed, DEVICE.lock()).await
}

fn pending(studio: &mut Studio, id: u32, attempt: u32) -> bool {
    matches!(Session::camera_choice(studio, id), Some(Choice::Pending(active)) if *active == attempt)
}

pub(crate) async fn change(
    state: &SharedStudio,
    id: u32,
    recording_id: u32,
    attempt: u32,
    confirmed: bool,
    acquire: impl Future<Output = tokio::sync::MutexGuard<'static, ()>>,
) -> Result<bool, &'static str> {
    {
        let mut studio = lock(state)?;
        if studio.recording_id != recording_id || !studio.continuous() {
            return Ok(false);
        }
        let Some(choice) = Session::camera_choice(&mut studio, id) else {
            return Ok(false);
        };
        // IPC tasks can start out of order. An off command also cancels a
        // matching on command that hasn't reached this lock yet.
        if attempt == 0 || attempt < choice.attempt() {
            return Ok(false);
        }
        if !confirmed {
            *choice = Choice::Off(attempt);
            studio.stop_camera();
            return Ok(false);
        }
        if attempt == choice.attempt() || !matches!(choice, Choice::Off(_)) {
            return Ok(matches!(choice, Choice::On(active) if *active == attempt));
        }
        *choice = Choice::Pending(attempt);
    }

    let lease = acquire.await;
    if !pending(&mut *lock(state)?, id, attempt) {
        return Ok(false);
    }
    let camera = tauri::async_runtime::spawn_blocking(move || Capture::open(lease))
        .await
        .ok()
        .and_then(Result::ok);
    let mut studio = lock(state)?;
    if !pending(&mut studio, id, attempt) {
        drop(studio);
        if let Some(camera) = camera {
            camera.stop();
        }
        return Ok(false);
    }
    let enabled = camera.is_some();
    let choice = Session::camera_choice(&mut studio, id).ok_or(UNAVAILABLE)?;
    *choice = if enabled {
        Choice::On(attempt)
    } else {
        Choice::Off(attempt)
    };
    studio.camera = camera;
    Ok(enabled)
}

#[tauri::command]
pub fn camera_frame(
    state: State<'_, SharedStudio>,
    id: u32,
    recording_id: u32,
    attempt: u32,
) -> Result<InvokeResponseBody, &'static str> {
    let mut studio = lock(&state)?;
    if !studio.continuous()
        || studio.recording_id != recording_id
        || !matches!(Session::camera_choice(&mut studio, id), Some(Choice::On(active)) if *active == attempt)
    {
        return Err(UNAVAILABLE);
    }
    let (origin, elapsed) = studio.camera_clock().ok_or(UNAVAILABLE)?;
    let frame = studio
        .camera
        .as_mut()
        .ok_or(UNAVAILABLE)?
        .latest(origin, elapsed)?;
    if !frame.is_empty() {
        studio
            .conversation
            .as_mut()
            .ok_or(UNAVAILABLE)?
            .video_submitted = true;
    }
    Ok(InvokeResponseBody::Raw(frame))
}
