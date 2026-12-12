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
    let permission = studio.prepare_capture().unwrap();
    assert!(studio.prepare_capture().is_err());
    studio.clear();
    assert!(studio.idle());
    studio.begin().unwrap();
    let new_request = studio.prepare_capture().unwrap();
    assert!(permission.check().is_err());
    assert!(new_request.check().is_ok());
    assert!(studio.pending);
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
