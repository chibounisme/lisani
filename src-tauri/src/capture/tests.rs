use super::devices::input_error;
use super::*;
use crate::audio::Clip;
use rtrb::RingBuffer;

#[test]
fn lost_audio_is_flagged_and_the_remaining_sound_is_preserved() {
    let (mut frames, receiver) = RingBuffer::new(4800);
    let meter = Meter::default();
    for _ in 0..100 {
        meter.feed(&mut frames, &[0.2_f32; 96], 2);
    }
    assert!(!meter.interrupted.load(Ordering::Acquire));
    meter.feed(&mut frames, &[0.2_f32; 80], 2);
    drop(frames);
    let state = meter.status(1).unwrap();
    assert!(state.interrupted);
    assert_eq!(state.analyzed_ms, None);
    assert!(!state.speech && !state.clipping);
    assert!(meter.check_input().is_err());
    assert!(state.level > 0.0);
    let saved = drain(receiver, &meter, crate::audio::RATE);
    assert_eq!(saved.len(), 4800);
    assert!(saved.iter().all(|s| *s == 0.2));
}

#[test]
fn distinguish_busy_disconnected_and_denied_inputs() {
    use cpal::{Error, ErrorKind};
    let message = |kind| input_error(Error::new(kind));
    assert_eq!(message(ErrorKind::DeviceNotAvailable), NO_DEVICE);
    assert_eq!(message(ErrorKind::DeviceBusy), "error.closeMic");
    #[cfg(target_os = "macos")]
    assert_eq!(message(ErrorKind::PermissionDenied), "error.allowMac");
    #[cfg(target_os = "linux")]
    assert_eq!(message(ErrorKind::PermissionDenied), "error.deniedMic");
    #[cfg(windows)]
    assert_eq!(message(ErrorKind::PermissionDenied), "error.allowWindows");
}

use crate::audio::{FRAME, RATE};
use monitor::Monitor;

#[test]
fn live_levels_respond_in_one_frame_and_stay_on_the_same_frequency() {
    let mut live = Monitor::new(RATE).unwrap();
    let meter = Meter::default();
    let tone = |bin: usize| {
        (0..FRAME)
            .map(move |i| 0.14 * (std::f32::consts::TAU * (bin * i) as f32 / FRAME as f32).sin())
    };
    let mut samples: Vec<_> = tone(4).collect();
    live.update(&samples, &meter).unwrap();
    let status = meter.status(42).unwrap();
    let serialized = serde_json::to_value(&status).unwrap();
    assert_eq!(serialized["recordingId"], 42);
    assert_eq!(serialized["analyzedMs"], 20);
    live.update(&samples, &meter).unwrap();
    assert_eq!(meter.status(42).unwrap().analyzed_ms, Some(20));
    assert_eq!(status.levels.len(), 25);
    assert!(status.levels[3] > 0.65);
    for _ in 0..15 {
        samples.extend(tone(4));
        live.update(&samples, &meter).unwrap();
        assert_eq!(meter.status(42).unwrap().levels, status.levels);
    }
    samples.extend(tone(40));
    live.update(&samples, &meter).unwrap();
    let next = meter.status(42).unwrap();
    assert_eq!(next.analyzed_ms, Some(340));
    assert!(next.levels[17] > next.levels[3] && next.levels[3] > 0.);
    samples.extend([0.; 10 * FRAME]);
    live.update(&samples, &meter).unwrap();
    assert!(
        meter
            .status(42)
            .unwrap()
            .levels
            .iter()
            .all(|level| *level == 0.)
    );
}

#[test]
fn clipping_requires_repeated_peaks_and_clears_when_input_settles() {
    for rate in [11_025, 16_000, 44_100, 48_000] {
        let mut live = Monitor::new(rate).unwrap();
        let meter = Meter::default();
        let mut samples = vec![0.; rate];
        samples[0] = 1.0;
        live.update(&samples, &meter).unwrap();
        assert!(!meter.status(1).unwrap().clipping);
        samples.extend(vec![1.; rate]);
        live.update(&samples, &meter).unwrap();
        assert!(meter.status(1).unwrap().clipping);
        samples.extend(vec![0.; rate]);
        live.update(&samples, &meter).unwrap();
        assert!(!meter.status(1).unwrap().clipping);
        samples.extend([1., -1.].into_iter().cycle().take(rate));
        live.update(&samples, &meter).unwrap();
        assert!(meter.status(1).unwrap().clipping);
    }
}

#[test]
fn monitor_resampling_leaves_the_full_input_available_for_review() {
    let rate = 48_000;
    let meter = Meter::default();
    let (mut frames, receiver) = RingBuffer::new(2 * rate);
    let source: Vec<i16> = (0..rate * 2).map(|i| (i % 2000) as i16 - 1000).collect();
    for chunk in source.chunks(128) {
        let stereo: Vec<_> = chunk.iter().flat_map(|&s| [s, s]).collect();
        meter.feed(&mut frames, &stereo, 2);
    }
    drop(frames);
    let samples = drain(receiver, &meter, rate);
    assert_eq!(samples.len(), source.len());
    assert!(
        samples
            .iter()
            .zip(source)
            .all(|(&sample, raw)| sample == f32::from(raw) / 32768.)
    );
    let state = meter.status(2).unwrap();
    assert!(!state.interrupted);
    assert!(state.levels.iter().any(|level| *level > 0.));
    let clip = Clip::from_input(samples, rate, false).unwrap();
    assert_eq!(clip.duration_ms(), 2000);
}

#[test]
fn an_unsupported_monitor_reports_unavailability_without_discarding_audio() {
    let (mut frames, receiver) = RingBuffer::new(FRAME);
    let meter = Meter::default();
    meter.feed(&mut frames, &[0.25; FRAME], 1);
    drop(frames);
    let saved = drain(receiver, &meter, 0);
    assert_eq!(saved.len(), FRAME);
    let status = meter.status(3).unwrap();
    assert!(!status.interrupted);
    assert_eq!(status.analyzed_ms, None);
}

#[test]
fn isolated_clicks_do_not_count_as_an_answer() {
    use crate::delivery::{Signal, measure};
    let samples: Vec<f32> = (0..7 * RATE)
        .map(|i| if i % (RATE / 4) < 64 { 0.3 } else { 0.0 })
        .collect();
    let meter = Meter::default();
    let mut monitor = Monitor::new(RATE).unwrap();
    for count in (FRAME..=samples.len()).step_by(FRAME) {
        monitor.update(&samples[..count], &meter).unwrap();
        assert!(!meter.status(1).unwrap().speech);
    }
    let take = Clip::from_input(samples, RATE, false).unwrap();
    assert_eq!(measure(&take).unwrap().signal, Signal::NoSpeech);
}

#[test]
#[ignore = "requires a locally synthesized fixture"]
fn system_audio_preserves_timing_for_live() {
    use crate::delivery::{Signal, measure};

    let file = std::env::var_os("LISANI_TEST_WAV").expect("run npm run test:speech");
    let fixture = crate::wav::from_wav(&std::fs::read(file).unwrap()).unwrap();
    let recording = Recording::synthetic(&fixture.samples).unwrap();
    let meter = recording.start().unwrap();
    meter.wait_for_audio().unwrap();
    let clip = recording.finish().unwrap();
    assert_eq!(measure(&clip).unwrap().signal, Signal::Usable);
    assert_eq!(fixture.duration_ms(), clip.duration_ms());
    assert!(clip.frames.is_empty());
    assert_eq!(
        meter.status(1).unwrap().analyzed_ms,
        Some(clip.samples.len() / FRAME * crate::audio::FRAME_MS)
    );
}

#[cfg(feature = "smoke")]
#[test]
fn live_fixture_fits_one_poll_and_retains_the_expected_signal() {
    use crate::delivery::{Signal, measure};

    let recording = Recording::prepare(None, true, || Ok(())).unwrap();
    let meter = recording.start().unwrap();
    meter.wait_for_audio().unwrap();
    use base64::Engine;
    let audio = recording.finish_stream().unwrap().audio;
    let data = base64::engine::general_purpose::STANDARD
        .decode(audio)
        .unwrap();
    let mono = data
        .as_chunks::<2>()
        .0
        .iter()
        .map(|pair| i16::from_le_bytes(*pair) as f32 / 32767.)
        .collect();
    let take = Clip::from_input(mono, RATE, false).unwrap();
    assert!(!take.interrupted);
    assert!(take.duration_ms() <= 500);
    let expected = if std::env::var_os("LISANI_TEST_WAV").is_some() {
        Signal::Usable
    } else {
        Signal::NoSpeech
    };
    assert_eq!(measure(&take).unwrap().signal, expected);
    assert_eq!(
        meter.status(1).unwrap().analyzed_ms,
        Some(take.duration_ms())
    );
}

#[test]
fn unknown_test_input_never_opens_a_device() {
    let result = Recording::prepare(Some("unknown-fixture".into()), true, || {
        panic!("Test attempted to open a device");
    });
    assert!(matches!(result, Err(NO_DEVICE)));
}
