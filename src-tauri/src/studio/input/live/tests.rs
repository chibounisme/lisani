use crate::{
    audio::RATE,
    capture::Recording,
    conversation::Session,
    studio::{self, Pending, SharedStudio, input, lock},
};
use base64::{Engine, engine::general_purpose::STANDARD};
use serde_json::{Value, json};
use std::time::{Duration, Instant};
use tauri::{
    Manager, State,
    test::{MockRuntime, mock_builder, mock_context, noop_assets},
};

fn app(live: bool, camera: bool) -> tauri::App<MockRuntime> {
    let app = mock_builder()
        .manage(SharedStudio::default())
        .build(mock_context(noop_assets()))
        .unwrap();
    let state = app.state::<SharedStudio>();
    studio::begin_session(state.clone()).unwrap();
    let mut session = Session::test_active(camera);
    session.live_id = live.then_some(1);
    lock(&state).unwrap().conversation = Some(session);
    app
}

fn record(state: &SharedStudio, live: bool, camera: bool) -> u32 {
    let mut studio = lock(state).unwrap();
    studio.prepare_capture().unwrap();
    let samples = [vec![0.5; RATE / 4], vec![-0.5; RATE / 4]].concat();
    let fixture = Recording::fixture(&samples, live);
    let (meter, _) = input::activate(&mut studio, fixture, camera).unwrap();
    studio.pending = None;
    studio.watchdog = live.then(|| studio::watchdog::Watchdog::new(Instant::now()));
    let id = studio.recording_id;
    let deadline = Instant::now() + Duration::from_secs(2);
    while json!(meter.status(id).unwrap())["analyzedMs"] != 500 {
        assert!(Instant::now() < deadline);
        std::thread::sleep(Duration::from_millis(1));
    }
    id
}

fn live(state: &State<'_, SharedStudio>, id: u32) -> Result<Value, &'static str> {
    let status = input::meter(state.clone(), Some(1), Some(id), Some(true))?;
    Ok(json!(status)["live"].clone())
}

#[tokio::test]
async fn start_and_poll_require_the_matching_call_mode_and_id() {
    for streaming in [true, false] {
        let app = app(streaming, false);
        let state = app.state::<SharedStudio>();
        let wrong_mode = (!streaming).then_some(1);
        for call in [wrong_mode, Some(2)] {
            let start =
                input::start_recording(app.handle().clone(), state.clone(), None, None, call);
            assert_eq!(start.await, Err("This conversation has ended."));
            assert!(!lock(&state).unwrap().capturing());
        }
        let id = record(&state, streaming, false);
        let plain = input::meter(state.clone(), None, None, None).unwrap();
        assert!(json!(plain).get("live").is_none());
        for (call, recording, confirmed) in [
            (Some(1), Some(id), None),
            (Some(1), Some(id), Some(false)),
            (Some(1), None, Some(true)),
            (None, Some(id), Some(true)),
            (Some(2), Some(id), Some(true)),
            (Some(1), Some(id + 1), Some(true)),
        ] {
            assert!(input::meter(state.clone(), call, recording, confirmed).is_err());
        }
        assert_eq!(live(&state, id).is_ok(), streaming);
        input::cancel_recording(state.clone()).await.unwrap();
        assert!(live(&state, id).is_err());
    }
}

#[tokio::test]
async fn a_full_queue_drains_in_order_once_and_preserves_the_complete_take() {
    let app = app(true, false);
    let state = app.state::<SharedStudio>();
    let id = record(&state, true, false);
    let media = live(&state, id).unwrap();
    assert_eq!(media["frames"], json!([]));
    let pcm = STANDARD.decode(media["audio"].as_str().unwrap()).unwrap();
    let first = 16384i16.to_le_bytes().repeat(RATE / 4);
    let last = (-16384i16).to_le_bytes().repeat(RATE / 4);
    assert_eq!(pcm, [first, last].concat());
    assert_eq!(live(&state, id).unwrap(), json!({"audio":"","frames":[]}));
    let take = input::finish_recording(state.clone(), None).await.unwrap();
    assert!(live(&state, id).is_err());
    let clip = lock(&state).unwrap().clip(take.id).unwrap();
    assert_eq!(clip.samples.len(), RATE / 2);
    assert_eq!(clip.samples[0], 0.5);
    // The stream cannot bypass validation for the retained copy.
    assert!(
        crate::camera::live_media(state.clone(), take.id)
            .await
            .is_err()
    );
    clip.speech_verified
        .store(true, std::sync::atomic::Ordering::Release);
    let receipt = crate::camera::live_media(state.clone(), take.id)
        .await
        .unwrap();
    assert_eq!(json!(receipt), json!({"audio":"","frames":[]}));
    assert!(crate::camera::live_media(state, take.id).await.is_err());
}

#[tokio::test]
async fn reviewing_an_answer_keeps_the_same_input_running_for_the_next_words() {
    let app = app(true, false);
    let state = app.state::<SharedStudio>();
    let id = record(&state, true, false);
    live(&state, id).unwrap();
    let finish = |through_ms| {
        input::finish_recording(
            state.clone(),
            Some(super::Boundary {
                live_id: 1,
                recording_id: id,
                through_ms,
            }),
        )
    };
    assert!(finish(520).await.is_err());
    let take = finish(240).await.unwrap();
    assert_eq!(take.duration_ms, 240);
    assert!(finish(500).await.is_err());
    assert!(live(&state, id).is_ok());
    let clip = lock(&state).unwrap().clip(take.id).unwrap();
    clip.speech_verified
        .store(true, std::sync::atomic::Ordering::Release);
    crate::camera::live_media(state.clone(), take.id)
        .await
        .unwrap();
    assert!(live(&state, id).is_ok());
    assert!(finish(240).await.is_err());
    let next = finish(500).await.unwrap();
    assert_eq!(next.duration_ms, 260);
    let next_clip = lock(&state).unwrap().clip(next.id).unwrap();
    assert_eq!(next_clip.samples[0], 0.5);
    assert_eq!(next_clip.samples[RATE / 100], -0.5);
    input::cancel_recording(state.clone()).await.unwrap();
    assert!(live(&state, id).is_err());
    assert!(finish(500).await.is_err());
}

#[test]
fn pending_capture_wrong_consent_cancelled_sessions_and_reload_release_no_media() {
    let app = app(true, false);
    let state = app.state::<SharedStudio>();
    let id = record(&state, true, false);
    for pending in [Pending::Opening, Pending::Finishing] {
        lock(&state).unwrap().pending = Some(pending);
        assert!(live(&state, id).is_err());
    }
    {
        let mut studio = lock(&state).unwrap();
        studio.pending = None;
        let mut partner = Session::test_active(true);
        partner.live_id = Some(1);
        studio.conversation = Some(partner);
    }
    assert!(live(&state, id).is_err());
    lock(&state).unwrap().session.cancel();
    assert!(live(&state, id).is_err());
    lock(&state).unwrap().clear();
    assert!(live(&state, id).is_err());
}

#[tokio::test]
async fn unmuting_does_not_invalidate_an_answer_still_being_checked() {
    let app = app(true, false);
    let state = app.state::<SharedStudio>();
    let id = record(&state, true, false);
    live(&state, id).unwrap();
    let take = input::finish_recording(
        state.clone(),
        Some(super::Boundary {
            live_id: 1,
            recording_id: id,
            through_ms: 500,
        }),
    )
    .await
    .unwrap();
    input::cancel_recording(state.clone()).await.unwrap();
    let next = record(&state, true, false);
    let clip = lock(&state).unwrap().clip(take.id).unwrap();
    assert!(
        crate::camera::live_media(state.clone(), take.id)
            .await
            .is_err()
    );
    clip.speech_verified
        .store(true, std::sync::atomic::Ordering::Release);
    crate::camera::live_media(state.clone(), take.id)
        .await
        .unwrap();
    assert!(
        crate::camera::live_media(state.clone(), take.id)
            .await
            .is_err()
    );
    assert!(live(&state, id).is_err());
    assert!(live(&state, next).is_ok());
}

#[tokio::test]
async fn unmuting_cannot_revive_an_old_recording_id() {
    let app = app(true, false);
    let state = app.state::<SharedStudio>();
    let old = record(&state, true, false);
    input::cancel_recording(state.clone()).await.unwrap();
    let current = record(&state, true, false);
    assert!(live(&state, old).is_err());
    assert!(live(&state, current).is_ok());
}

#[cfg(feature = "smoke")]
#[tokio::test]
async fn live_video_is_fresh_and_does_not_consume_the_review_frames() {
    let app = app(true, true);
    let state = app.state::<SharedStudio>();
    let id = record(&state, true, true);
    let media = live(&state, id).unwrap();
    assert_eq!(media["frames"].as_array().unwrap().len(), 1);
    assert_eq!(media["frames"][0]["atMs"], 400);
    assert!(
        lock(&state)
            .unwrap()
            .conversation
            .as_ref()
            .unwrap()
            .video_submitted
    );
    assert_eq!(live(&state, id).unwrap()["frames"], json!([]));
    let take = input::finish_recording(state.clone(), None).await.unwrap();
    let clip = lock(&state).unwrap().clip(take.id).unwrap();
    assert_eq!(clip.frames.len(), 3);
    assert_eq!(json!(clip.frames.last().unwrap()), media["frames"][0]);
    clip.speech_verified
        .store(true, std::sync::atomic::Ordering::Release);
    let receipt = crate::camera::live_media(state, take.id).await.unwrap();
    assert_eq!(json!(receipt), json!({"audio":"","frames":clip.frames}));
}
