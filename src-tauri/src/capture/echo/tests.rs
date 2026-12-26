use super::Playback;
use crate::{
    audio::{FRAME, RATE},
    capture::{Meter, Pcm, monitor::Monitor},
};

fn signal(mut seed: u32, len: usize) -> Vec<f32> {
    let mut last = 0.;
    (0..len)
        .map(|i| {
            seed = seed.wrapping_mul(1664525).wrapping_add(1013904223);
            last = 0.8 * last + (seed as f32 / u32::MAX as f32 - 0.5) * 0.34;
            last * (0.65 + 0.35 * (i as f32 * 0.002).sin())
        })
        .collect()
}

fn energy(data: &[f32]) -> f32 {
    data.iter().map(|s| s * s).sum()
}

fn capture(rate: usize, mic: &[f32], speaker: &[f32]) -> Vec<f32> {
    let mut monitor = Monitor::new(rate).unwrap();
    let meter = Meter::new(true);
    let mut pcm = vec![];
    let mut input = vec![];
    let mut played = 0;
    let mut source = 0;
    while source < mic.len() {
        let through = (source + rate / 50).min(mic.len());
        input.extend_from_slice(&mic[source..through]);
        // Worklet batches 40 ms and a poll can land 20 ms later.
        if played + 2 * FRAME <= speaker.len() && played + 3 * FRAME <= through * RATE / rate {
            let part = &speaker[played..played + 2 * FRAME];
            meter.playback(vec![Playback {
                at_ms: (played * 1000 / RATE) as i32,
                data: Pcm::encode(part.iter().copied()).audio,
            }]);
            played += part.len();
        }
        monitor.update(&input, &meter).unwrap();
        let mut recent = meter.recent.lock().unwrap();
        pcm.extend(recent.audio(vec![]).unwrap());
        let ms = recent.status(0., false, 1).analyzed_ms.unwrap();
        monitor.release(&mut input, ms);
        assert!(through * RATE / rate <= pcm.len() + RATE / 6);
        source = through;
    }
    let tail = monitor.flush(&input, &meter).unwrap();
    pcm.extend(meter.recent.lock().unwrap().audio(tail).unwrap());
    assert_eq!(pcm.len(), mic.len() * RATE / rate);
    pcm
}

#[test]
fn loudspeaker_reflections_are_rejected_without_muting_an_interruption() {
    let len = 8 * RATE;
    let far = signal(944, len);
    let mut local = signal(5422, len);
    let split = len / 2;
    local[..split].fill(0.);
    for delay in [96, 900, 2800] {
        let mut mic = local.clone();
        for i in delay..len {
            mic[i] += far[i - delay] * 0.55;
            if i >= delay + 300 {
                mic[i] += far[i - delay - 300] * 0.16;
            }
        }
        let output = capture(RATE, &mic, &far);
        let echo = energy(&output[RATE..split]) / energy(&mic[RATE..split]);
        assert!(echo < 0.01, "delay {delay}, echo power ratio {echo}");
        let spoken = &local[split..];
        let mixed = &output[split..];
        let kept = energy(mixed) / energy(spoken);
        let correlation = mixed.iter().zip(spoken).map(|(x, y)| x * y).sum::<f32>()
            / (energy(spoken) * energy(mixed)).sqrt();
        assert!(
            (0.5..1.3).contains(&kept) && correlation > 0.83,
            "delay {delay}, retained {kept}, correlation {correlation}"
        );
    }
}

#[test]
fn a_headset_does_not_suppress_the_start_of_the_call_or_interruptions() {
    let voice = signal(3, 4 * RATE);
    let reference = signal(97, voice.len());
    let output = capture(RATE, &voice, &reference);
    assert!(output == voice);
}

#[test]
fn a_loud_colored_room_path_is_suppressed_without_cutting_off_a_reply() {
    let len = 15 * RATE;
    let mut render = signal(888, len);
    for sample in &mut render {
        *sample *= 0.52;
    }
    let mut voice = signal(99, len);
    let start = 9 * RATE;
    voice[..start].fill(0.);
    render[13 * RATE..].fill(0.);
    let mut mic = voice.clone();
    let paths = [
        (0, 0.44),
        (13, -0.48),
        (38, 0.61),
        (57, -0.59),
        (90, 0.52),
        (123, 0.56),
        (187, -0.52),
        (246, 0.47),
        (319, -0.36),
        (529, 0.28),
    ];
    for (i, sample) in mic.iter_mut().enumerate() {
        for (delay, gain) in paths {
            if let Some(at) = i.checked_sub(895 + delay + 4 * usize::from(i > 4 * RATE)) {
                *sample += gain * render[at];
            }
        }
    }
    let output = capture(RATE, &mic, &render);
    let ratio = energy(&output[RATE..start]) / energy(&mic[RATE..start]);
    let mixed = &output[start..13 * RATE];
    let spoken = &voice[start..13 * RATE];
    let retained = energy(mixed) / energy(spoken);
    let correlation = mixed.iter().zip(spoken).map(|(x, y)| x * y).sum::<f32>()
        / (energy(spoken) * energy(mixed)).sqrt();
    assert!(
        ratio < 0.03 && (0.45..1.35).contains(&retained) && correlation > 0.8,
        "echo ratio {ratio}, retained {retained}, correlation {correlation}"
    );
    assert!(output[14 * RATE..] == voice[14 * RATE..]);
}

#[test]
fn lost_or_silent_render_preserves_the_local_voice_and_the_final_sample() {
    let mut local = signal(19, 2 * RATE + 157);
    *local.last_mut().unwrap() = 0.71;
    assert_eq!(capture(RATE, &local, &[]), local);
    assert_eq!(capture(RATE, &local, &vec![0.; local.len()]), local);
    let short = signal(123, RATE / 5);
    assert_eq!(&capture(RATE, &local, &short)[RATE..], &local[RATE..]);
}

#[test]
fn a_late_playback_start_keeps_the_sample_clock_across_resampling_and_stop() {
    for rate in [16_000, 44_100, 48_000] {
        let mut reference = vec![0.; RATE / 2];
        reference.extend(signal(29, RATE / 4));
        let mut local = vec![0.; 2 * rate + rate / 123];
        let index = local.len() - 80;
        local[index] = 0.9;
        let pcm = capture(rate, &local, &reference);
        let peak = pcm
            .iter()
            .enumerate()
            .max_by(|a, b| a.1.abs().total_cmp(&b.1.abs()))
            .unwrap();
        assert!(peak.0.abs_diff(index * RATE / rate) <= 1 && *peak.1 > 0.1);
    }
}

#[test]
fn a_reply_during_the_first_half_second_keeps_its_opening_sound() {
    let len = 2 * RATE;
    let speaker = signal(115, len);
    let mut local = signal(334, len);
    let start = RATE / 4;
    local[..start].fill(0.);
    let mut mic = local.clone();
    for i in 1170..len {
        mic[i] += 0.74 * speaker[i - 895] - 0.36 * speaker[i - 1170];
    }
    let output = capture(RATE, &mic, &speaker);
    let spoken = &local[start..start + RATE / 3];
    let recovered = &output[start..start + RATE / 3];
    let retained = energy(recovered) / energy(spoken);
    let correlation = recovered
        .iter()
        .zip(spoken)
        .map(|(x, y)| x * y)
        .sum::<f32>()
        / (energy(spoken) * energy(recovered)).sqrt();
    assert!(
        retained > 0.25 && correlation > 0.75,
        "retained {retained}, correlation {correlation}"
    );
}

#[test]
fn only_valid_in_order_partner_samples_can_start_cancellation_on_a_live_mic() {
    let part = |at_ms, signal| Playback {
        at_ms,
        data: Pcm::encode([signal; FRAME].into_iter()).audio,
    };
    let private = Meter::new(false);
    private.playback(vec![part(0, 0.25)]);
    assert!(!private.has_playback());
    let live = Meter::new(true);
    live.playback((0..13).map(|i| part(i * 20, 0.4)).collect());
    live.playback(vec![
        Playback {
            at_ms: 0,
            data: "invalid".into(),
        },
        Playback {
            at_ms: 0,
            data: "A".repeat(1800),
        },
    ]);
    assert!(!live.has_playback());
    live.playback(vec![part(-10, 0.25), part(-10, 0.5), part(30, -0.25)]);
    assert!(live.has_playback());
    assert_eq!(live.reference(-(FRAME as i64)), [0.25; FRAME]);
    assert_eq!(live.reference(0), [0.; FRAME]);
    assert_eq!(live.reference(FRAME as i64), [-0.25; FRAME]);
}
