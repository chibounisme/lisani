use super::*;
use crate::audio::RATE;
use crate::capture::Recording;

#[test]
fn pitch_estimate_tracks_periodic_frames_and_skips_flat_input() {
    let tone = |frequency: f32| {
        (0..640)
            .map(|i| (i as f32 * std::f32::consts::TAU * frequency / RATE as f32).sin() * 0.15)
            .collect::<Vec<_>>()
    };
    for frequency in [95.0, 165.0, 240.0, 320.0] {
        assert!((pitch::estimate(&tone(frequency)).unwrap().0 - frequency).abs() < 4.0);
    }
    assert_eq!(pitch::estimate(&[0.2; 640]), None);
    assert_eq!(pitch::estimate(&[0.0; 640]), None);
}

#[test]
fn only_internal_gaps_between_speech_get_markers() {
    let mut speech = vec![false; 100];
    speech.extend([true; 40]);
    speech.extend([false; 75]);
    speech.extend([true; 55]);
    speech.extend([false; 250]);
    assert_eq!(
        gaps(&speech),
        vec![Span {
            start_ms: 2800,
            end_ms: 4300
        }]
    );
    for (frames, count) in [(19, 0), (20, 1)] {
        let mut flags = vec![true];
        flags.extend(vec![false; frames]);
        flags.push(true);
        assert_eq!(gaps(&flags).len(), count);
    }
}

#[test]
fn unusable_takes_have_no_timing_or_pitch_evidence() {
    for (volume, interrupted, expected) in [
        (0., false, Signal::NoSpeech),
        (0.001, false, Signal::Quiet),
        (1., false, Signal::Clipping),
        (0.3, true, Signal::Interrupted),
    ] {
        let clip = Clip::from_input(vec![volume; RATE], RATE, interrupted).unwrap();
        let delivery = measure(&clip).unwrap();
        assert_eq!(delivery.signal, expected);
        assert_eq!(delivery.span_ms, 0);
        assert!(delivery.gaps.is_empty());
        assert!(delivery.pitch_hz.is_none());
        assert!(delivery.pitch_change.is_none());
    }
}

fn tone(start_hz: f32, end_hz: f32, ms: usize) -> Vec<f32> {
    let len = ms * RATE / 1000;
    let mut phase = 0.0;
    (0..len)
        .map(|i| {
            let hz = start_hz + (end_hz - start_hz) * i as f32 / len as f32;
            phase += hz * std::f32::consts::TAU / RATE as f32;
            0.10 * phase.sin() + 0.08 * (phase * 3.0).sin() + 0.05 * (phase * 5.0).sin()
        })
        .collect()
}

fn ending_glide(start_hz: f32, end_hz: f32) -> Clip {
    let mut samples = tone(160., 160., 600);
    samples.extend(tone(200., 200., 600));
    samples.extend(tone(start_hz, end_hz, 600));
    Clip::from_input(samples, RATE, false).unwrap()
}

#[test]
fn opposite_endings_with_the_same_pitch_range() {
    let clip = ending_glide(160., 200.);
    let rise = measure(&clip).unwrap();
    let fall = measure(&ending_glide(200., 160.)).unwrap();
    assert_eq!(rise.signal, Signal::Usable);
    assert_eq!(fall.signal, Signal::Usable);
    assert_eq!(rise.pitch_hz, Some([160, 200]));
    assert_eq!(rise.pitch_hz, fall.pitch_hz);
    let json = serde_json::to_value(&rise).unwrap();
    assert_eq!(json["spanMs"], 1800);
    assert_eq!(json["pitchChange"]["startMs"], 1200);
    assert_eq!(json["pitchChange"]["endMs"], 1800);
    let up = rise.pitch_change.unwrap();
    let down = fall.pitch_change.unwrap();
    assert!((up.semitones - 1.9).abs() < 0.3);
    assert!((down.semitones + 1.9).abs() < 0.3);
    assert_eq!(
        clip.slice(up.start_ms, up.end_ms).unwrap().len(),
        RATE * 6 / 10
    );
}

#[test]
fn movement_estimates_follow_the_same_interval_at_different_pitches() {
    for first in [95., 120., 160., 200., 240., 300., 360.] {
        for shift in [-4.0_f32, -2., 0., 2., 4.] {
            let last = first * 2.0f32.powf(shift / 12.);
            let delivery = measure(&ending_glide(first, last)).unwrap();
            let movement = delivery.pitch_change.unwrap().semitones;
            let expected = 12. * ((first + 3. * last) / (3. * first + last)).log2();
            assert!((movement - expected).abs() < 0.3, "{first} Hz to {last} Hz");
        }
    }
}

#[test]
fn timing_excludes_leading_and_trailing_silence_but_keeps_a_deliberate_pause() {
    let mut samples = vec![0.; RATE];
    samples.extend(tone(160., 200., 800));
    samples.extend(vec![0.; RATE / 2]);
    samples.extend(tone(200., 160., 800));
    samples.extend(vec![0.; RATE * 3]);
    let clip = Clip::from_input(samples, RATE, false).unwrap();
    let delivery = measure(&clip).unwrap();
    assert_eq!(delivery.span_ms, 2100);
    assert_eq!(delivery.speech_ms, 1600);
    assert_eq!(
        delivery.gaps,
        [Span {
            start_ms: 1800,
            end_ms: 2300
        }]
    );
    let change = delivery.pitch_change.unwrap();
    assert_eq!((change.start_ms, change.end_ms), (2500, 3100));
    assert!(change.semitones < 0.);
}

#[test]
fn steady_pitch_and_a_change_in_volume_are_independent() {
    let mut samples = tone(160., 200., 3000);
    samples.extend(tone(180., 180., 600).into_iter().map(|v| 0.5 * v));
    let clip = Clip::from_input(samples, RATE, false).unwrap();
    let delivery = measure(&clip).unwrap();
    assert_eq!(delivery.pitch_change.unwrap().semitones, 0.);
    assert_eq!(delivery.ending.unwrap().difference_db, -6);
}

#[test]
fn avoid_measuring_across_an_octave_jump_a_pause_or_a_short_ending() {
    let first = tone(160., 160., 300);
    for (gap, hz) in [(0, 320.), (400, 160.)] {
        let mut samples = first.clone();
        samples.extend(vec![0.; gap * RATE / 1000]);
        samples.extend(tone(hz, hz, 300));
        let delivery = measure(&Clip::from_input(samples, RATE, false).unwrap()).unwrap();
        assert_eq!(delivery.signal, Signal::Usable);
        assert!(delivery.pitch_change.is_none());
    }
    for ms in [580, 600] {
        let mut samples = vec![0.; RATE / 2];
        samples.extend(tone(160., 200., ms));
        let delivery = measure(&Clip::from_input(samples, RATE, false).unwrap()).unwrap();
        assert_eq!(delivery.span_ms, ms);
        assert_eq!(delivery.pitch_change.is_some(), ms == 600);
    }
}

#[test]
fn two_competing_tones_or_a_weak_ending_cannot_support_a_pitch_marker() {
    for first in [110., 130., 160., 200., 240., 270.] {
        let rising = tone(first, first + 20., 600);
        for other in [95., 150., 200., 300., 410.] {
            let falling = tone(other, other - 20., 600);
            let samples = rising.iter().zip(falling).map(|(a, b)| a + b).collect();
            let delivery = measure(&Clip::from_input(samples, RATE, false).unwrap()).unwrap();
            assert_eq!(delivery.signal, Signal::Usable);
            assert!(delivery.pitch_change.is_none());
        }
    }
    let mut samples = tone(160., 200., 600);
    samples.extend(tone(160., 180., 600).into_iter().map(|v| 0.01 * v));
    let delivery = measure(&Clip::from_input(samples, RATE, false).unwrap()).unwrap();
    assert_eq!(delivery.signal, Signal::Usable);
    assert!(delivery.pitch_change.is_none());
}

#[test]
fn out_of_range_tones_do_not_get_reported_an_octave_lower() {
    let delivery = measure(&ending_glide(510., 620.)).unwrap();
    assert!(delivery.pitch_change.is_none());
}

#[test]
fn mixed_microphones_preserve_timing_and_withhold_pitch_and_ending_level() {
    let first = tone(160., 200., 1800);
    let second = tone(200., 160., 1800);
    let mut recording = Recording::synthetic(&first).unwrap();
    recording
        .replace_input(Recording::synthetic(&second).unwrap())
        .unwrap();
    let switched = measure(&recording.finish().unwrap()).unwrap();
    let single = Recording::synthetic(&[first, second].concat()).unwrap();
    let reference = measure(&single.finish().unwrap()).unwrap();
    assert_eq!(switched.signal, Signal::Usable);
    assert_eq!(switched.span_ms, reference.span_ms);
    assert_eq!(switched.speech_ms, reference.speech_ms);
    assert_eq!(switched.gaps, reference.gaps);
    assert!(
        reference.pitch_change.is_some()
            && reference.pitch_hz.is_some()
            && reference.ending.is_some()
    );
    assert!(
        switched.pitch_change.is_none() && switched.pitch_hz.is_none() && switched.ending.is_none()
    );
}
