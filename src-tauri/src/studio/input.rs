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
        studio.prepare_capture()?;
        studio.recording_id
    };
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
    studio.check_capture_time()?;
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

pub(crate) fn dictation_ids(studio: &super::Studio) -> Option<(u32, u32)> {
    if studio.capturing() {
        return None;
    }
    Some((
        studio.recording_id.checked_add(1)?,
        studio.next_id.checked_add(1)?,
    ))
}

pub(crate) fn finished(studio: &super::Studio, recording: u32, take: u32) -> bool {
    !studio.capturing()
        && studio.recording_id == recording
        && studio.next_id == take
        && studio.clip(take).is_ok()
}

#[test]
fn a_new_capture_or_discard_closes_the_original_dictation_destination() {
    use crate::audio::{Clip, RATE};
    let mut studio = super::Studio::default();
    studio.begin().unwrap();
    let (id, take) = dictation_ids(&studio).unwrap();
    studio.prepare_capture().unwrap();
    assert!(dictation_ids(&studio).is_none());
    studio.pending = None;
    let clip = Clip::from_input(vec![0.25; RATE], RATE, false).unwrap();
    assert_eq!(studio.insert(clip).unwrap().id, take);
    assert!(finished(&studio, id, take));
    let clip = studio.clips.remove(&take).unwrap();
    assert!(!finished(&studio, id, take));
    studio.clips.insert(take, clip);
    studio.prepare_capture().unwrap();
    studio.pending = None;
    assert!(!finished(&studio, id, take));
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
    match &result {
        Ok(caption) => crate::dictation::preview(&app, recording_id, caption),
        Err(_) => crate::dictation::preview_failed(&app, recording_id),
    }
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

#[test]
fn late_permission_cannot_start_an_expired_shortcut_or_block_the_next_practice() {
    use std::time::Instant;

    let mut studio = super::Studio::default();
    studio.begin().unwrap();
    studio.prepare_capture().unwrap();
    let input = || Recording::synthetic(&[0.5; 800]);
    studio.capture_before = Some(Instant::now());
    assert!(activate(&mut studio, input()).is_err());
    assert!(!studio.capturing());
    assert!(studio.prepare_capture().is_err());
    studio.clear();
    studio.begin().unwrap();
    studio.prepare_capture().unwrap();
    assert!(activate(&mut studio, input()).is_ok());
    assert!(studio.capturing());
}
