use super::*;
use crate::audio::RATE;
use tauri::{
    Manager,
    async_runtime::block_on,
    test::{MockRuntime, mock_builder, mock_context, noop_assets},
};

fn studio_app() -> tauri::App<MockRuntime> {
    mock_builder()
        .manage(SharedStudio::default())
        .build(mock_context(noop_assets()))
        .unwrap()
}

#[test]
fn a_native_stop_closes_only_its_stream_and_keeps_the_take_for_review() {
    let mut studio = Studio::default();
    studio.begin().unwrap();
    let session = studio.session.clone();
    let samples = vec![0.25; RATE];
    studio.recording = Some(Recording::synthetic(&samples).unwrap());
    assert!(!studio.stop_input(&Session::default()));
    assert!(studio.recording.as_ref().unwrap().start().is_ok());
    assert!(studio.stop_input(&session));
    assert!(studio.stop_input(&session));
    let recording = studio.end_capture().unwrap();
    assert!(recording.start().is_err());
    assert_eq!(recording.finish().unwrap().samples, samples);
    assert!(session.check().is_ok());
}

#[cfg(not(target_os = "macos"))]
#[test]
fn desktop_input_access_is_unknown_without_a_reliable_status_query() {
    assert_eq!(input::microphone_access(), "unknown");
}

#[test]
fn a_discarded_take_cannot_be_replayed_or_finish_analysis_on_a_new_answer() {
    let mut studio = Studio::default();
    let old = studio
        .insert(Clip::from_input(vec![0.25; RATE], RATE, false).unwrap())
        .unwrap();
    let in_flight = studio.clip(old.id).unwrap();
    studio.clear();
    let new = studio
        .insert(Clip::from_input(vec![0.12; RATE], RATE, false).unwrap())
        .unwrap();
    assert!(in_flight.cancelled.load(Ordering::Acquire));
    assert!(studio.clip(old.id).is_err());
    assert_eq!(studio.clip(new.id).unwrap().duration_ms(), 1000);
}

#[test]
fn permission_arriving_after_a_reload_cannot_start_capture() {
    let mut studio = Studio::default();
    assert!(studio.prepare_capture().is_err());
    studio.begin().unwrap();
    assert!(!studio.capturing());
    let permission = studio.prepare_capture().unwrap();
    assert!(studio.capturing());
    let previous = studio.recording_id;
    assert!(studio.prepare_capture().is_err());
    studio.clear();
    assert!(!studio.capturing());
    assert!(studio.idle());
    studio.begin().unwrap();
    let new_request = studio.prepare_capture().unwrap();
    assert_ne!(studio.recording_id, previous);
    assert!(permission.check().is_err());
    assert!(new_request.check().is_ok());
    assert!(studio.pending == Some(Pending::Opening));
}

#[test]
fn a_window_with_a_saved_recording_is_not_idle_until_the_recording_is_discarded() {
    let app = studio_app();
    let state = app.state::<SharedStudio>();
    let clip = Clip::from_input(vec![0.; RATE], RATE, false).unwrap();
    let saved = lock(&state).unwrap().insert(clip).unwrap();
    assert!(!lock(&state).unwrap().in_practice);
    assert!(!lock(&state).unwrap().idle());
    discard_clip(state.clone(), saved.id).unwrap();
    assert!(lock(&state).unwrap().idle());
}

#[test]
fn cancelling_a_gesture_refuses_capture_before_permission_or_device_setup() {
    let mut studio = Studio::default();
    studio.begin().unwrap();
    studio.session.cancel();
    assert!(studio.prepare_capture().is_err());
    assert!(!studio.capturing());
}

#[test]
fn cancelled_dictation_releases_pending_capture_without_clearing_a_new_take() {
    let mut studio = Studio::default();
    studio.begin().unwrap();
    let waiting = studio.prepare_capture().unwrap();
    waiting.cancel();
    studio.clear_cancelled();
    assert!(studio.idle());
    assert!(waiting.check().is_err());
    studio.begin().unwrap();
    let next = studio.prepare_capture().unwrap();
    studio.clear_cancelled();
    assert!(next.check().is_ok());
    assert!(studio.capturing());
}

#[test]
fn cancellation_does_not_clear_another_take_or_override_a_pending_start() {
    let app = studio_app();
    let state = app.state::<SharedStudio>();
    begin_session(state.clone()).unwrap();
    let clip = Clip::from_input(vec![0.0; RATE], RATE, false).unwrap();
    let previous = lock(&state).unwrap().insert(clip).unwrap();
    assert!(block_on(input::cancel_recording(state.clone())).is_err());
    let request = lock(&state).unwrap().prepare_capture().unwrap();
    assert_eq!(block_on(input::cancel_recording(state.clone())), Err(BUSY));
    assert!(request.check().is_ok());
    assert!(lock(&state).unwrap().clip(previous.id).is_ok());
}

#[test]
fn an_installation_blocks_new_practice_and_history_playback() {
    let mut studio = Studio {
        installing: true,
        ..Studio::default()
    };
    assert!(!studio.idle());
    assert_eq!(studio.begin(), Err(INSTALLING));
    let clip = Clip::from_input(vec![0.0; RATE], RATE, false).unwrap();
    assert_eq!(studio.insert(clip).err(), Some(INSTALLING));
    studio.clear();
    assert!(studio.installing);
    studio.installing = false;
    studio.begin().unwrap();
}

#[test]
#[ignore = "opens the default audio output and plays a silent sample"]
fn silent_playback_belongs_to_the_active_player() {
    use playback::{play_clip, position, stop_playback};

    let app = studio_app();
    let state = app.state::<SharedStudio>();
    let insert = || {
        lock(&state)
            .unwrap()
            .insert(Clip::from_input(vec![0.; RATE * 3], RATE, false).unwrap())
            .unwrap()
            .id
    };
    let first = insert();
    let second = insert();
    block_on(play_clip(state.clone(), first, "previous".into(), 0, 3000)).unwrap();
    block_on(play_clip(state.clone(), second, "active".into(), 250, 3000)).unwrap();
    assert_eq!(position(state.clone(), "previous".into()).unwrap(), None);
    block_on(stop_playback(state.clone(), Some("previous".into()))).unwrap();
    discard_clip(state.clone(), first).unwrap();
    let start = position(state.clone(), "active".into()).unwrap().unwrap();
    assert!(start >= 250);
    std::thread::sleep(std::time::Duration::from_millis(300));
    assert!(position(state.clone(), "active".into()).unwrap().unwrap() > start);
    block_on(stop_playback(state.clone(), Some("active".into()))).unwrap();
    assert_eq!(position(state, "active".into()).unwrap(), None);
}

#[cfg(target_os = "linux")]
#[test]
#[ignore = "requires the isolated device in scripts/test-audio.sh"]
fn virtual_microphone_preserves_speech_and_releases_the_input() {
    use crate::delivery::{Signal, measure};
    use cpal::traits::{DeviceTrait, HostTrait};

    let fixture = std::env::var("LISANI_TEST_SPEECH").unwrap();
    assert_eq!(std::env::var("PULSE_SOURCE").unwrap(), "lisani.monitor");
    let device = cpal::default_host()
        .input_devices()
        .unwrap()
        .filter_map(|device| device.id().ok())
        .find(|id| id.id() == "lisani_monitor")
        .expect("private monitor");
    let app = studio_app();
    let state = app.state::<SharedStudio>();
    begin_session(state.clone()).unwrap();
    block_on(input::start_recording(
        app.handle().clone(),
        state.clone(),
        Some(device.to_string()),
    ))
    .unwrap();
    assert!(
        std::process::Command::new("paplay")
            .arg("--device=lisani")
            .arg(fixture)
            .status()
            .unwrap()
            .success()
    );
    std::thread::sleep(std::time::Duration::from_millis(250));
    let take = block_on(input::finish_recording(state.clone())).unwrap();
    assert!(input::meter(state.clone()).is_err());
    assert!(!take.interrupted);
    assert!(take.duration_ms > 1000);
    let clip = lock(&state).unwrap().clip(take.id).unwrap();
    assert_eq!(measure(&clip).unwrap().signal, Signal::Usable);
}

#[cfg(target_os = "linux")]
#[test]
#[ignore = "requires an unavailable default and a working second output"]
fn a_failed_default_output_never_routes_a_take_to_another_device() {
    use cpal::traits::{DeviceTrait, HostTrait};

    assert_eq!(std::env::var("PULSE_SINK").unwrap(), "lisani");
    let backup = cpal::default_host()
        .output_devices()
        .unwrap()
        .find(|device| device.id().is_ok_and(|id| id.id() == "lisani_backup"))
        .expect("available second output");
    backup.default_output_config().unwrap();
    let app = studio_app();
    let state = app.state::<SharedStudio>();
    let take = lock(&state)
        .unwrap()
        .insert(Clip::from_input(vec![0.; RATE], RATE, false).unwrap())
        .unwrap();
    assert!(
        block_on(playback::play_clip(
            state.clone(),
            take.id,
            "test".into(),
            0,
            1000
        ))
        .is_err()
    );
    assert!(lock(&state).unwrap().playback.is_none());
}
