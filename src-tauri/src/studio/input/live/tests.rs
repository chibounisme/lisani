use crate::{
    audio::RATE,
    capture::Recording,
    conversation::Session,
    studio::{self, SharedStudio, input, lock},
};
use base64::{Engine, engine::general_purpose::STANDARD};
use serde_json::{Value, json};
use std::time::{Duration, Instant};
use tauri::{
    Manager, State,
    test::{MockRuntime, mock_builder, mock_context, noop_assets},
};

#[cfg(feature = "smoke")]
mod camera;

fn app() -> tauri::App<MockRuntime> {
    let app = mock_builder()
        .manage(SharedStudio::default())
        .build(mock_context(noop_assets()))
        .unwrap();
    let state = app.state::<SharedStudio>();
    studio::begin_session(state.clone()).unwrap();
    let session = Session::test_active(false);
    lock(&state).unwrap().conversation = Some(session);
    app
}

fn record(state: &SharedStudio) -> u32 {
    let mut studio = lock(state).unwrap();
    studio.prepare_capture().unwrap();
    let samples = [vec![0.5; RATE / 4], vec![-0.5; RATE / 4]].concat();
    let fixture = Recording::fixture(&samples, true);
    let (meter, _) = input::activate(&mut studio, fixture).unwrap();
    studio.pending = None;
    studio.watchdog = Some(studio::watchdog::Watchdog::new(Instant::now(), true));
    let id = studio.recording_id;
    let deadline = Instant::now() + Duration::from_secs(2);
    while json!(meter.status(id).unwrap())["analyzedMs"] != 500 {
        assert!(Instant::now() < deadline);
        std::thread::sleep(Duration::from_millis(1));
    }
    id
}

fn live(state: &State<'_, SharedStudio>, id: u32) -> Result<Value, &'static str> {
    let status = input::meter(state.clone(), Some(1), Some(id), Some(true), None)?;
    Ok(json!(status)["live"].clone())
}

#[tokio::test]
async fn start_and_poll_require_the_matching_call_mode_and_id() {
    let app = app();
    let state = app.state::<SharedStudio>();
    let start = input::start_recording(app.handle().clone(), state.clone(), None, 2);
    assert_eq!(start.await, Err("This conversation has ended."));
    assert!(!lock(&state).unwrap().capturing());
    let id = record(&state);
    let plain = input::meter(state.clone(), None, None, None, None).unwrap();
    assert!(json!(plain).get("live").is_none());
    assert!(input::meter(state.clone(), None, None, None, Some(vec![])).is_err());
    for (call, recording, confirmed) in [
        (Some(1), Some(id), None),
        (Some(1), Some(id), Some(false)),
        (Some(1), None, Some(true)),
        (None, Some(id), Some(true)),
        (Some(2), Some(id), Some(true)),
        (Some(1), Some(id + 1), Some(true)),
    ] {
        assert!(input::meter(state.clone(), call, recording, confirmed, None).is_err());
    }
    assert!(live(&state, id).is_ok());
    input::cancel_recording(state.clone()).await.unwrap();
    assert!(live(&state, id).is_err());
}

#[tokio::test]
async fn a_full_queue_drains_in_order_exactly_once() {
    let app = app();
    let state = app.state::<SharedStudio>();
    let id = record(&state);
    let media = live(&state, id).unwrap();
    let pcm = STANDARD.decode(media["audio"].as_str().unwrap()).unwrap();
    let first = 16384i16.to_le_bytes().repeat(RATE / 4);
    let last = (-16384i16).to_le_bytes().repeat(RATE / 4);
    assert_eq!(pcm, [first, last].concat());
    assert_eq!(live(&state, id).unwrap(), json!({"audio":""}));
    let tail = input::stop_live_input(state.clone(), 1, id, None)
        .await
        .unwrap();
    assert!(tail.audio.is_empty());
    assert!(live(&state, id).is_err());
    assert!(
        input::stop_live_input(state.clone(), 1, id, None)
            .await
            .is_err()
    );
}

#[tokio::test]
async fn unpolled_audio_survives_a_switch_and_a_stale_stop_cannot_release_the_next_input() {
    let app = app();
    let state = app.state::<SharedStudio>();
    let id = record(&state);
    assert!(
        input::stop_live_input(state.clone(), 2, id, None)
            .await
            .is_err()
    );
    let first = input::stop_live_input(state.clone(), 1, id, None)
        .await
        .unwrap();
    assert_eq!(STANDARD.decode(first.audio).unwrap().len(), RATE);
    let next = record(&state);
    assert!(
        input::stop_live_input(state.clone(), 1, id, None)
            .await
            .is_err()
    );
    assert!(live(&state, id).is_err());
    assert!(live(&state, next).is_ok());
    input::cancel_recording(state.clone()).await.unwrap();
}

#[tokio::test]
async fn waiting_for_camera_shutdown_cannot_block_polling_or_reopen_after_mute() {
    use crate::camera::{camera_access, sharing::change};
    for off in [true, false] {
        let app = app();
        let state = app.state::<SharedStudio>();
        let id = record(&state);
        let request = async {
            assert!(live(&state, id).is_ok());
            if off {
                assert!(!camera_access(state.clone(), 1, id, 1, false).await.unwrap());
            } else {
                input::stop_live_input(state.clone(), 1, id, None)
                    .await
                    .unwrap();
            }
            static DEVICE: tokio::sync::Mutex<()> = tokio::sync::Mutex::const_new(());
            DEVICE.lock().await
        };
        assert!(!change(&state, 1, id, 1, true, request).await.unwrap());
        assert!(lock(&state).unwrap().camera.is_none());
        assert_eq!(live(&state, id).is_ok(), off);
        if off {
            input::cancel_recording(state).await.unwrap();
        }
    }
}

#[cfg(feature = "smoke")]
#[tokio::test]
async fn consent_applies_to_one_recording_and_camera_off_keeps_audio_going() {
    use crate::camera::{camera_access, camera_frame};
    let app = app();
    let state = app.state::<SharedStudio>();
    let id = record(&state);
    assert!(camera_frame(state.clone(), 1, id, 1).is_err());
    assert!(
        !camera_access(state.clone(), 1, id + 1, 1, true)
            .await
            .unwrap()
    );
    assert!(!camera_access(state.clone(), 2, id, 1, true).await.unwrap());
    assert!(camera_access(state.clone(), 1, id, 1, true).await.unwrap());
    assert!(camera_frame(state.clone(), 2, id, 1).is_err());
    let frame = camera::packet(camera_frame(state.clone(), 1, id, 1).unwrap());
    assert_eq!(u32::from_le_bytes(frame[..4].try_into().unwrap()), 483);
    assert_eq!(&frame[4..], include_bytes!("../../../camera/gray.jpg"));
    assert!(camera::packet(camera_frame(state.clone(), 1, id, 1).unwrap()).is_empty());
    assert!(
        lock(&state)
            .unwrap()
            .conversation
            .as_ref()
            .unwrap()
            .video_submitted
    );
    assert!(!camera_access(state.clone(), 1, id, 1, false).await.unwrap());
    assert!(camera_frame(state.clone(), 1, id, 2).is_err());
    assert!(live(&state, id).is_ok());
    assert!(camera_access(state.clone(), 1, id, 2, true).await.unwrap());
    input::stop_live_input(state.clone(), 1, id, None)
        .await
        .unwrap();
    let next = record(&state);
    assert!(camera_frame(state.clone(), 1, next, 2).is_err());
    assert!(!camera_access(state.clone(), 1, id, 2, true).await.unwrap());
    input::cancel_recording(state).await.unwrap();
}
