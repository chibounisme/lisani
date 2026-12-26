use super::{Pending, SharedStudio, Studio, input, lock};
use crate::{audio::RATE, capture::Pcm};
use serde::Serialize;
use std::time::Instant;
use tauri::{AppHandle, Runtime, State};

const ENDED: &str = "This recording has ended.";

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LocalAudio {
    data: String,
    duration_ms: usize,
}

fn prepare(studio: &mut Studio, confirmed: bool) -> Result<u32, &'static str> {
    if !confirmed || studio.conversation.is_some() || studio.input_check.is_some() {
        return Err(ENDED);
    }
    studio.prepare_capture()?;
    studio.private_take = Some(studio.recording_id);
    Ok(studio.recording_id)
}

#[tauri::command]
pub async fn start_take<R: Runtime>(
    app: AppHandle<R>,
    state: State<'_, SharedStudio>,
    device_id: Option<String>,
    confirmed: bool,
) -> Result<u32, &'static str> {
    let id = prepare(&mut *lock(&state)?, confirmed)?;
    input::capture_input(app, state, device_id, id, false).await?;
    Ok(id)
}

pub(super) fn renew(studio: &mut Studio) -> Result<(), &'static str> {
    if studio.conversation.is_some()
        || !studio.streaming()
        || studio.private_take != Some(studio.recording_id)
    {
        return Err(ENDED);
    }
    if !studio
        .watchdog
        .as_mut()
        .is_some_and(|watch| watch.renew(Instant::now()))
    {
        studio.end_capture();
        return Err(ENDED);
    }
    Ok(())
}

fn encode(recording: crate::capture::Recording) -> Result<LocalAudio, &'static str> {
    let clip = recording.finish()?;
    if clip.interrupted || clip.samples.len() > RATE * 120 {
        return Err(ENDED);
    }
    let duration_ms = clip.samples.len() / (RATE / 1000);
    let pcm = clip.samples.into_iter().take(duration_ms * (RATE / 1000));
    Ok(LocalAudio {
        data: Pcm::encode(pcm).audio,
        duration_ms,
    })
}

#[tauri::command]
pub async fn finish_take(
    state: State<'_, SharedStudio>,
    recording_id: u32,
) -> Result<LocalAudio, &'static str> {
    let (recording, session) = {
        let mut studio = lock(&state)?;
        studio.session.check()?;
        if studio.recording_id != recording_id {
            return Err(ENDED);
        }
        renew(&mut studio)?;
        let recording = studio.end_capture().ok_or(ENDED)?;
        studio.pending = Some(Pending::Finishing);
        (recording, studio.session.clone())
    };
    let result = tauri::async_runtime::spawn_blocking(move || encode(recording)).await;
    let mut studio = lock(&state)?;
    session.check()?;
    studio.pending = None;
    result.map_err(|_| ENDED)?
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{capture::Recording, conversation::Session, studio::watchdog::Watchdog};
    use base64::{Engine, engine::general_purpose::STANDARD};
    use tauri::{
        Manager,
        test::{mock_builder, mock_context, noop_assets},
    };

    #[test]
    fn private_capture_requires_consent_an_idle_microphone_and_no_call() {
        let mut studio = Studio::default();
        assert!(prepare(&mut studio, true).is_err());
        studio.begin().unwrap();
        assert!(prepare(&mut studio, false).is_err());
        studio.conversation = Some(Session::test_active(false));
        assert!(prepare(&mut studio, true).is_err());
        studio.conversation = None;
        studio.input_check = Some("device".into());
        assert!(prepare(&mut studio, true).is_err());
        studio.input_check = None;
        let id = prepare(&mut studio, true).unwrap();
        assert!(prepare(&mut studio, true).is_err());
        studio.clear();
        assert!(studio.check_opening(id).is_err());
    }

    #[tokio::test]
    async fn a_private_take_is_never_a_live_source_and_only_its_owner_can_finish() {
        let app = mock_builder()
            .manage(SharedStudio::default())
            .build(mock_context(noop_assets()))
            .unwrap();
        let state = app.state::<SharedStudio>();
        let first = {
            let mut studio = lock(&state).unwrap();
            studio.begin().unwrap();
            prepare(&mut studio, true).unwrap()
        };
        input::cancel_recording(state.clone()).await.unwrap();
        let id = {
            let mut studio = lock(&state).unwrap();
            let id = prepare(&mut studio, true).unwrap();
            studio.recording = Some(Recording::synthetic(&vec![0.5; RATE / 2]).unwrap());
            studio.pending = None;
            studio.watchdog = Some(Watchdog::new(Instant::now(), false));
            id
        };
        assert!(input::meter(state.clone(), Some(1), Some(id), Some(true), None).is_err());
        assert!(
            input::meter(state.clone(), None, None, None, None)
                .unwrap()
                .live
                .is_none()
        );
        assert!(
            input::stop_live_input(state.clone(), 1, id, None)
                .await
                .is_err()
        );
        assert!(finish_take(state.clone(), first).await.is_err());
        let clip = finish_take(state.clone(), id).await.unwrap();
        assert_eq!(clip.duration_ms, 500);
        assert_eq!(
            STANDARD.decode(clip.data).unwrap(),
            16384i16.to_le_bytes().repeat(RATE / 2)
        );
        assert!(finish_take(state.clone(), id).await.is_err());
        assert!(!lock(&state).unwrap().capturing());
    }
}
