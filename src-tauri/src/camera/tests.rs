use super::*;
use crate::{audio::RATE, conversation::Session, studio};
use tauri::{
    Manager,
    async_runtime::block_on,
    test::{MockRuntime, mock_builder, mock_context, noop_assets},
};

fn app(camera: bool) -> tauri::App<MockRuntime> {
    let app = mock_builder()
        .manage(SharedStudio::default())
        .build(mock_context(noop_assets()))
        .unwrap();
    let state = app.state::<SharedStudio>();
    studio::begin_session(state.clone()).unwrap();
    lock(&state).unwrap().conversation = Some(Session::test_active(camera));
    app
}

fn frame(at_ms: u32) -> Frame {
    Frame {
        at_ms,
        jpeg: include_bytes!("gray.jpg").to_vec(),
    }
}

fn clip() -> Clip {
    let mut clip = Clip::from_input(vec![0.; RATE], RATE, false).unwrap();
    clip.samples[..4].copy_from_slice(&[-1., 0., 0.5, 1.]);
    clip
}

fn insert(state: &SharedStudio, frames: Vec<Frame>) -> u32 {
    let mut clip = clip();
    clip.frames = frames;
    let mut studio = lock(state).unwrap();
    let id = studio.insert(clip).unwrap().id;
    studio.conversation.as_mut().unwrap().recording = Some(id);
    id
}

#[test]
fn both_capture_and_export_must_match_camera_consent() {
    assert!(!block_on(camera_access(false)));
    for enabled in [true, false] {
        let app = app(enabled);
        let state = app.state::<SharedStudio>();
        let start = studio::input::start_recording(
            app.handle().clone(),
            state.clone(),
            None,
            Some(!enabled),
        );
        assert!(block_on(start).is_err());
        assert!(!lock(&state).unwrap().capturing());
        let id = insert(&state, if enabled { vec![] } else { vec![frame(0)] });
        lock(&state)
            .unwrap()
            .clip(id)
            .unwrap()
            .speech_verified
            .store(true, Ordering::Release);
        assert!(block_on(live_media(state, id)).is_err());
    }
}

#[cfg(all(not(target_os = "macos"), not(feature = "smoke")))]
#[test]
fn unsupported_hosts_decline_even_when_the_user_opts_in() {
    assert!(!block_on(camera_access(true)));
    assert_eq!(Capture::start().err(), Some(UNAVAILABLE));
}

#[test]
fn only_the_current_verified_take_can_be_read_once() {
    let app = app(true);
    let state = app.state::<SharedStudio>();
    let old = insert(&state, vec![]);
    let id = insert(&state, vec![frame(5), frame(205)]);
    assert!(block_on(live_media(state.clone(), id)).is_err());
    for key in [old, id] {
        lock(&state)
            .unwrap()
            .clip(key)
            .unwrap()
            .speech_verified
            .store(true, Ordering::Release);
    }
    assert!(block_on(live_media(state.clone(), old)).is_err());
    let media = block_on(live_media(state.clone(), id)).unwrap();
    let audio = STANDARD.decode(&media.audio).unwrap();
    assert_eq!(audio.len(), 2 * RATE);
    assert_eq!(&audio[..8], &[1, 128, 0, 0, 0, 64, 255, 127]);
    let json = serde_json::to_value(media).unwrap();
    assert_eq!(json["frames"][1]["atMs"], 205);
    assert_eq!(json["frames"][1]["jpeg"], STANDARD.encode(frame(205).jpeg));
    assert!(block_on(live_media(state.clone(), id)).is_err());
    lock(&state).unwrap().clear();
    assert!(block_on(live_media(state, id)).is_err());
}

#[test]
fn a_discard_or_reload_during_encoding_invalidates_the_read() {
    for reload in [true, false] {
        let app = app(false);
        let state = app.state::<SharedStudio>();
        let id = insert(&state, vec![]);
        let clip = current(&lock(&state).unwrap(), id).unwrap();
        clip.speech_verified.store(true, Ordering::Release);
        assert!(media(&clip).unwrap().frames.is_empty());
        if reload {
            lock(&state).unwrap().clear();
        } else {
            studio::discard_clip(state.clone(), id).unwrap();
        }
        assert!(media(&clip).is_err());
        assert!(current(&lock(&state).unwrap(), id).is_err());
    }
}

#[test]
fn reject_missing_stale_malformed_and_oversized_frames() {
    assert!(!covered(&[], 100));
    assert!(!covered(&[frame(0)], 2000));
    assert!(!covered(&[frame(0), frame(2000)], 2050));
    assert!(!covered(&[frame(0), frame(0)], 100));
    assert!(!covered(&[frame(10), frame(5)], 100));
    assert!(!valid_frames(&[frame(100)], 100));
    assert!(!valid_frames(&vec![frame(0); MAX_FRAMES + 1], 1000));
    let mut image = frame(0);
    image.jpeg.pop();
    assert!(!valid_frames(&[image], 100));
    let mut image = frame(0);
    image.jpeg.resize(MAX_FRAME_BYTES - 2, 0);
    image.jpeg.extend([0xff, 0xd9]);
    let frames: Vec<_> = (0..=MAX_CLIP_BYTES / MAX_FRAME_BYTES)
        .map(|at| Frame {
            at_ms: at as u32,
            jpeg: image.jpeg.clone(),
        })
        .collect();
    assert!(valid_frames(&frames[..frames.len() - 1], 1000));
    assert!(!valid_frames(&frames, 1000));
    image.jpeg.insert(10, 0);
    assert!(!valid_frames(&[image], 100));
}

#[test]
fn a_camera_failure_or_interruption_never_downgrades_to_audio_only() {
    let mut clip = clip();
    clip.speech_verified.store(true, Ordering::Release);
    clip.frames = vec![frame(1100)];
    assert_eq!(media(&clip).err(), Some(UNAVAILABLE));
    clip.frames.clear();
    clip.interrupted = true;
    assert!(media(&clip).is_err());
    clip.interrupted = false;
    clip.samples.resize(120 * RATE + 1, 0.);
    assert!(media(&clip).is_err());
}

#[cfg(feature = "smoke")]
#[test]
fn synthetic_camera_records_and_cancels_with_the_microphone() {
    use crate::capture::Recording;

    assert!(block_on(camera_access(true)));
    let mut recording = Recording::synthetic(&clip().samples).unwrap();
    recording.enable_camera().unwrap();
    assert!(!recording.can_switch());
    recording.start().unwrap();
    recording.stop_input();
    recording.stop_input();
    assert!(recording.start().is_err());
    let clip = recording.finish().unwrap();
    assert_eq!(clip.frames.len(), 5);
    assert_eq!(clip.frames[4].at_ms, 800);
}
