#[cfg(all(target_os = "macos", not(feature = "smoke")))]
use super::macos;
use super::{Capture, Choice, Frame, UNAVAILABLE};
use crate::{
    conversation::Session,
    studio::{SharedStudio, Studio, lock},
};
use std::sync::Arc;
use tauri::State;

async fn permission() -> bool {
    #[cfg(all(target_os = "macos", not(feature = "smoke")))]
    return tauri::async_runtime::spawn_blocking(macos::request)
        .await
        .unwrap_or(false);
    #[cfg(any(not(target_os = "macos"), feature = "smoke"))]
    return cfg!(feature = "smoke");
}

#[tauri::command]
pub async fn camera_access(
    state: State<'_, SharedStudio>,
    id: u32,
    recording_id: u32,
    confirmed: bool,
) -> Result<bool, &'static str> {
    change(&state, id, recording_id, confirmed, permission()).await
}

fn pending(studio: &mut Studio, id: u32, token: &Arc<()>) -> bool {
    matches!(Session::camera_choice(studio, id), Some(Choice::Pending(current)) if Arc::ptr_eq(current, token))
}

pub(crate) async fn change(
    state: &SharedStudio,
    id: u32,
    recording_id: u32,
    confirmed: bool,
    request: impl Future<Output = bool>,
) -> Result<bool, &'static str> {
    let token = Arc::new(());
    {
        let mut studio = lock(state)?;
        if studio.recording_id != recording_id || !studio.continuous() {
            return Ok(false);
        }
        let Some(choice) = Session::camera_choice(&mut studio, id) else {
            return Ok(false);
        };
        if !confirmed {
            studio.stop_camera();
            return Ok(false);
        }
        if !matches!(choice, Choice::Off) {
            return Ok(matches!(choice, Choice::On));
        }
        *choice = Choice::Pending(token.clone());
    }

    let granted = request.await;
    // Neither the permission prompt nor AVFoundation startup may hold the microphone lock.
    let camera = if granted {
        if !pending(&mut *lock(state)?, id, &token) {
            return Ok(false);
        }
        tauri::async_runtime::spawn_blocking(Capture::open)
            .await
            .ok()
            .and_then(Result::ok)
    } else {
        None
    };
    let mut studio = lock(state)?;
    if !pending(&mut studio, id, &token) {
        drop(studio);
        if let Some(camera) = camera {
            camera.stop();
        }
        return Ok(false);
    }
    let enabled = camera.is_some();
    let choice = Session::camera_choice(&mut studio, id).ok_or(UNAVAILABLE)?;
    *choice = if enabled { Choice::On } else { Choice::Off };
    studio.camera = camera;
    Ok(enabled)
}

#[tauri::command]
pub fn camera_frame(
    state: State<'_, SharedStudio>,
    id: u32,
    recording_id: u32,
) -> Result<Option<Frame>, &'static str> {
    let mut studio = lock(&state)?;
    if !studio.continuous()
        || studio.recording_id != recording_id
        || !matches!(Session::camera_choice(&mut studio, id), Some(Choice::On))
    {
        return Err(UNAVAILABLE);
    }
    let (origin, elapsed) = studio.camera_clock().ok_or(UNAVAILABLE)?;
    let frame = studio
        .camera
        .as_mut()
        .ok_or(UNAVAILABLE)?
        .latest(origin, elapsed)?;
    if frame.is_some() {
        studio
            .conversation
            .as_mut()
            .ok_or(UNAVAILABLE)?
            .video_submitted = true;
    }
    Ok(frame)
}
