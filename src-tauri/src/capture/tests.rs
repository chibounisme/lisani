use super::devices::input_error;
use super::*;
use crate::audio::Clip;
use rtrb::RingBuffer;

impl Meter {
    pub(crate) fn synthetic_input(&self) -> impl FnMut(&[f32]) {
        let mut monitor = monitor::Monitor::new(crate::audio::RATE).unwrap();
        move |samples| monitor.update(samples, self).unwrap()
    }
}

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
    let missing = tempfile::tempdir().unwrap();
    assert!(
        meter
            .caption(&Recognizer::default(), missing.path())
            .is_err()
    );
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
    assert!(message(ErrorKind::DeviceBusy).contains("busy"));
    let denied = message(ErrorKind::PermissionDenied);
    #[cfg(target_os = "macos")]
    assert!(denied.contains("System Settings"));
    #[cfg(windows)]
    {
        assert!(denied.contains("desktop apps"));
        assert!(message(ErrorKind::BackendError).contains("Microphone"));
    }
    #[cfg(target_os = "linux")]
    assert!(denied.contains("access"));
}

use crate::{
    audio::{FRAME, RATE},
    speech::Recognizer,
};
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
        assert!(meter.snapshot(0, 0).unwrap().is_none());
        samples.extend(vec![0.; rate]);
        live.update(&samples, &meter).unwrap();
        assert!(!meter.status(1).unwrap().clipping);
        samples.extend([1., -1.].into_iter().cycle().take(rate));
        live.update(&samples, &meter).unwrap();
        assert!(meter.status(1).unwrap().clipping);
    }
}

#[test]
fn silent_or_unusable_audio_does_not_start_a_decoder() {
    let engine = Recognizer::default();
    let missing = tempfile::tempdir().unwrap();
    let path = missing.path().join("absent");
    for level in [0., 0.0001, 1.] {
        let meter = Meter::default();
        Monitor::new(RATE)
            .unwrap()
            .update(&vec![level; RATE], &meter)
            .unwrap();
        let caption = meter.caption(&engine, &path).unwrap();
        assert!(caption.text.is_empty() && caption.stable.is_empty());
    }
}

#[test]
fn preview_resampling_leaves_the_full_input_available_for_review() {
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
    let missing = tempfile::tempdir().unwrap();
    let error = meter.caption(&Recognizer::default(), missing.path()).err();
    assert!(error.is_some_and(|message| message.contains("Finish")));
}

#[test]
#[ignore = "uses the local synthetic voice fixture and downloaded test model"]
fn local_audio_keeps_live_words_through_a_pause_and_a_new_utterance() {
    let input = crate::speech::synthetic_voice();
    let model = crate::model::fixture_path();
    let missing = tempfile::tempdir().unwrap();
    let engine = Recognizer::default();
    let meter = Meter::default();
    let poll = |path: &std::path::Path| meter.caption(&engine, path);
    let mut monitor = Monitor::new(RATE).unwrap();
    let mut samples = Vec::new();
    let mut speech = false;
    for chunk in input[..3 * RATE].chunks(FRAME * 5) {
        samples.extend_from_slice(chunk);
        monitor.update(&samples, &meter).unwrap();
        speech |= meter.status(1).unwrap().speech;
    }
    assert!(speech);
    assert!(poll(&missing.path().join("absent")).is_err());
    let first = poll(&model).unwrap();
    assert!(!first.text.is_empty());
    assert!(poll(&model).unwrap().text == first.text);
    samples.extend_from_slice(&input[3 * RATE..]);
    samples.extend(vec![0.; RATE]);
    monitor.update(&samples, &meter).unwrap();
    let complete = poll(&model).unwrap();
    assert!(complete.text.to_ascii_lowercase().contains("thursday"));
    assert!(complete.text.to_ascii_lowercase().contains("customers"));
    assert!(complete.text.starts_with(&complete.stable) && !complete.stable.is_empty());
    samples.extend(vec![0.; 15 * RATE]);
    monitor.update(&samples, &meter).unwrap();
    assert!(!meter.status(1).unwrap().speech);
    assert!(poll(&model).unwrap().text == complete.text);
    samples.extend_from_slice(&input[..2 * RATE]);
    monitor.update(&samples, &meter).unwrap();
    let resumed = poll(&model).unwrap();
    assert!(resumed.text.starts_with(&complete.text));
    assert!(resumed.text.len() > complete.text.len());
    samples.extend_from_slice(&input[2 * RATE..]);
    monitor.update(&samples, &meter).unwrap();
    let next = poll(&model).unwrap();
    assert!(next.text.starts_with(&complete.text));
    assert!(next.text.to_ascii_lowercase().matches("thursday").count() == 2);
    assert!(meter.snapshot(0, 0).unwrap().unwrap().samples.len() <= 12 * RATE);
    meter.cancel_preview();
    assert!(poll(&model).is_err());
}

#[test]
fn isolated_clicks_do_not_start_captions_or_count_as_an_answer() {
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
    assert!(meter.snapshot(0, 0).unwrap().is_none());
    let take = Clip::from_input(samples, RATE, false).unwrap();
    assert_eq!(measure(&take).unwrap().signal, Signal::NoSpeech);
}
