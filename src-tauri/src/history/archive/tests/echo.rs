use super::*;
use crate::audio::RATE;

mod room;

const MS: usize = RATE / 1000;

fn track(name: &str, at: usize, samples: &[i16]) -> Chunk {
    Chunk {
        track: name.into(),
        at_ms: at as u64,
        duration_ms: (samples.len() / MS) as u64,
        data: STANDARD.encode(
            samples
                .iter()
                .flat_map(|s| s.to_le_bytes())
                .collect::<Vec<_>>(),
        ),
    }
}

fn decode(row: &Chunk) -> Vec<i16> {
    STANDARD
        .decode(&row.data)
        .unwrap()
        .as_chunks::<2>()
        .0
        .iter()
        .map(|b| i16::from_le_bytes(*b))
        .collect()
}

fn signal(mut seed: u32, duration_ms: usize) -> Vec<i16> {
    let mut pressure = 0.0;
    (0..duration_ms * MS)
        .map(|i| {
            seed = seed.wrapping_mul(1664525).wrapping_add(1013904223);
            pressure = pressure * 0.85 + f32::from((seed >> 16) as i16) * 0.15;
            let level = 0.6 + 0.3 * (i as f32 / 807.0).sin();
            (level * pressure) as i16
        })
        .collect()
}

fn energy(samples: &[i16]) -> f64 {
    samples.iter().map(|s| f64::from(*s).powi(2)).sum()
}

fn difference(a: &[i16], b: &[i16]) -> f64 {
    assert_eq!(a.len(), b.len());
    a.iter()
        .zip(b)
        .map(|(x, y)| (f64::from(*x) - f64::from(*y)).powi(2))
        .sum()
}

#[test]
fn reduces_delayed_room_echo_during_overlap_and_leaves_both_originals_intact() {
    let dir = tempfile::tempdir().unwrap();
    let mut db = History::open(dir.path()).unwrap();
    create(&db, "call", None);
    let partner = signal(2, 4500);
    let mut speaker = vec![0i16; partner.len()];
    speaker[750 * MS..1490 * MS].copy_from_slice(&signal(27, 740));
    speaker[3570 * MS..3980 * MS].copy_from_slice(&signal(841, 410));
    let voice: Vec<i16> = speaker
        .iter()
        .enumerate()
        .map(|(i, &s)| {
            let echo = |lag| {
                i.checked_sub(1277 + lag)
                    .map_or(0.0, |j| f32::from(partner[j]))
            };
            (f32::from(s) + 0.37 * echo(0usize) + 0.08 * echo(2) - 0.07 * echo(31)) as i16
        })
        .collect();
    db.append(
        "call",
        vec![track("partner", 0, &partner), track("you", 0, &voice)],
    )
    .unwrap();
    let clean = decode(&db.playback_voice("call", 0, 4500).unwrap()[0]);
    let solo = 1750 * MS..3200 * MS;
    let residual = energy(&clean[solo.clone()]) / energy(&voice[solo]);
    assert!(residual < 0.01, "Residual echo energy {residual}");
    let overlap = 750 * MS..1490 * MS;
    let error = difference(&speaker[overlap.clone()], &clean[overlap.clone()]);
    let prior = difference(&speaker[overlap.clone()], &voice[overlap]);
    assert!(
        error < prior * 0.25,
        "Double-talk residual energy {}",
        error / prior
    );
    let raw = db.media("call", 0, 4500, None).unwrap();
    assert_eq!(decode(&raw[0]), partner);
    assert_eq!(decode(&raw[1]), voice);
}

#[test]
fn a_seek_uses_the_same_reference_as_playing_through_and_preserves_mic_holes() {
    let dir = tempfile::tempdir().unwrap();
    let mut db = History::open(dir.path()).unwrap();
    create(&db, "call", None);
    let partner = signal(77, 4400);
    let voice: Vec<_> = partner.iter().map(|s| -s / 3).collect();
    db.append(
        "call",
        vec![
            track("partner", 0, &partner),
            track("you", 237, &voice[..2000 * MS]),
            track("you", 2600, &voice[2363 * MS..]),
        ],
    )
    .unwrap();
    let full = db.playback_voice("call", 0, 4637).unwrap();
    assert_eq!(full.len(), 2);
    assert_eq!((full[0].at_ms, full[0].duration_ms), (237, 2000));
    assert_eq!((full[1].at_ms, full[1].duration_ms), (2600, 2037));
    assert!(db.playback_voice("call", 2240, 2500).unwrap().is_empty());
    let clip = db.playback_voice("call", 3107, 3862).unwrap();
    assert_eq!(clip.len(), 1);
    let slice = (3107 - 2600) * MS..(3862 - 2600) * MS;
    let seek = decode(&clip[0]);
    assert_eq!(&seek[slice.clone()], &decode(&full[1])[slice.clone()]);
    let residual = energy(&seek[slice]) / energy(&voice[(3107 - 237) * MS..(3862 - 237) * MS]);
    assert!(residual < 0.005, "Delayed echo energy {residual}");
}

#[test]
fn clean_speech_silence_and_missing_or_unrelated_references_pass_through() {
    let dir = tempfile::tempdir().unwrap();
    let mut db = History::open(dir.path()).unwrap();
    create(&db, "call", None);
    let mut voice = signal(33, 3000);
    voice[500 * MS..800 * MS].fill(0);
    db.append("call", vec![track("you", 0, &voice)]).unwrap();
    assert_eq!(
        decode(&db.playback_voice("call", 0, 3000).unwrap()[0]),
        voice
    );
    db.append("call", vec![track("partner", 0, &signal(35, 2850))])
        .unwrap();
    assert_eq!(
        decode(&db.playback_voice("call", 0, 3000).unwrap()[0]),
        voice
    );
}

#[test]
fn never_adds_the_partner_to_a_quiet_microphone_when_loudspeakers_stop() {
    let dir = tempfile::tempdir().unwrap();
    let mut db = History::open(dir.path()).unwrap();
    create(&db, "call", None);
    let partner = signal(27, 4000);
    let mut mic: Vec<i16> = partner.iter().map(|s| s / 3).collect();
    let quiet = 1533 * MS..2533 * MS;
    mic[quiet.clone()].fill(1);
    mic[1800 * MS..2200 * MS].fill(0);
    db.append(
        "call",
        vec![track("you", 0, &mic), track("partner", 0, &partner)],
    )
    .unwrap();
    let clean = decode(&db.playback_voice("call", 0, 4000).unwrap()[0]);
    let residual = energy(&clean[..1000 * MS]) / energy(&mic[..1000 * MS]);
    assert!(
        residual < 0.01,
        "Echo energy before speaker cutoff {residual}"
    );
    let changed = difference(&clean[quiet.clone()], &mic[quiet.clone()]);
    assert_eq!(changed, 0., "Introduced energy while quiet");
}

#[test]
fn follows_a_negative_delay_and_preserves_speech_where_the_reference_is_missing() {
    let dir = tempfile::tempdir().unwrap();
    let mut db = History::open(dir.path()).unwrap();
    create(&db, "call", None);
    let partner = signal(29, 4200);
    let mut mic: Vec<i16> = partner.iter().map(|s| s / 3).collect();
    let near = 1650 * MS..2370 * MS;
    mic[near.clone()].copy_from_slice(&signal(21, 720));
    db.append(
        "call",
        vec![
            track("you", 0, &mic),
            track("partner", 80, &partner[..1600 * MS]),
            track("partner", 2480, &partner[2400 * MS..]),
        ],
    )
    .unwrap();
    let clean = decode(&db.playback_voice("call", 0, 4200).unwrap()[0]);
    assert!(energy(&clean[..1000 * MS]) < 0.01 * energy(&mic[..1000 * MS]));
    assert_eq!(&clean[near.clone()], &mic[near]);
}

#[test]
fn similar_pitch_without_broadband_evidence_is_insufficient_for_cancellation() {
    let dir = tempfile::tempdir().unwrap();
    let mut db = History::open(dir.path()).unwrap();
    create(&db, "call", None);
    let tone = |hz: f32| {
        (0..3000 * MS)
            .map(|i| (12000. * (std::f32::consts::TAU * hz * i as f32 / RATE as f32).sin()) as i16)
            .collect::<Vec<_>>()
    };
    let voice = tone(174.);
    db.append(
        "call",
        vec![track("you", 0, &voice), track("partner", 0, &tone(174.2))],
    )
    .unwrap();
    let clean = decode(&db.playback_voice("call", 0, 3000).unwrap()[0]);
    assert_eq!(difference(&clean, &voice), 0.);
}

#[test]
fn playback_at_the_maximum_window_size_keeps_its_earlier_reference() {
    let dir = tempfile::tempdir().unwrap();
    let mut db = History::open(dir.path()).unwrap();
    create(&db, "call", None);
    let partner = signal(947, 2000);
    let mic: Vec<i16> = partner.iter().map(|s| s / 4).collect();
    db.append(
        "call",
        vec![track("you", 3000, &mic), track("partner", 2770, &partner)],
    )
    .unwrap();
    let clean = decode(&db.playback_voice("call", 3000, 123000).unwrap()[0]);
    assert!(energy(&clean) < 0.001 * energy(&mic));
}
