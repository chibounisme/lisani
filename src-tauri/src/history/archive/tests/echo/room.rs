use super::*;

fn response() -> Vec<f32> {
    let mut seed = 152u32;
    let mut h = vec![0.; 1880];
    h[0] = 0.39;
    for i in 8..1850 {
        seed = seed.wrapping_mul(1664525).wrapping_add(1013904223);
        let reflection =
            0.19 * f32::from((seed >> 16) as i16) / 32768. * (-(i as f32) / 600.).exp();
        for (j, gain) in [
            0.25, 0.52, 0.82, 0.72, 0.15, -0.34, -0.49, -0.52, -0.28, -0.16, -0.08, -0.06,
        ]
        .iter()
        .enumerate()
        {
            h[i + j] += reflection * gain;
        }
    }
    h
}

#[test]
fn removes_room_reflections_beyond_50_ms_and_keeps_the_overlapping_voice() {
    let dir = tempfile::tempdir().unwrap();
    let mut db = History::open(dir.path()).unwrap();
    create(&db, "room", None);
    let partner: Vec<_> = signal(75, 3600).iter().map(|s| s / 3).collect();
    let mut human = vec![0i16; partner.len()];
    let speech = 1390 * MS..2080 * MS;
    human[speech.clone()].copy_from_slice(&signal(771, 690));
    let h = response();
    let mut room = vec![0.; partner.len() + 895 + h.len()];
    for (i, x) in partner.iter().enumerate() {
        for (v, a) in room[i + 895..].iter_mut().zip(&h) {
            *v += 0.65 * f32::from(*x) * a;
        }
    }
    let mic: Vec<_> = human
        .iter()
        .zip(room)
        .map(|(s, v)| (f32::from(*s) + v) as i16)
        .collect();
    db.append(
        "room",
        vec![track("you", 0, &mic), track("partner", 0, &partner)],
    )
    .unwrap();
    let clean = decode(&db.playback_voice("room", 0, 3600).unwrap()[0]);
    let solo = 2700 * MS..3500 * MS;
    let residual = energy(&clean[solo.clone()]) / energy(&mic[solo]);
    assert!(residual < 0.06, "Room echo energy {residual}");
    let changed = difference(&clean[speech.clone()], &human[speech.clone()]);
    let raw = difference(&mic[speech.clone()], &human[speech.clone()]);
    assert!(
        changed < 0.20 * raw,
        "Double-talk residual energy {}",
        changed / raw
    );
    let retained = human[speech.clone()]
        .iter()
        .zip(&clean[speech.clone()])
        .map(|(s, c)| f64::from(*s) * f64::from(*c))
        .sum::<f64>()
        / energy(&human[speech]);
    assert!(
        (0.88..1.12).contains(&retained),
        "Retained near speech {retained}"
    );
}

#[test]
fn leaves_an_unrelated_whisper_alone_and_reduces_even_clipped_copies() {
    let dir = tempfile::tempdir().unwrap();
    let mut db = History::open(dir.path()).unwrap();
    create(&db, "volume", None);
    let partner = signal(64211, 4900);
    let mut mic: Vec<_> = partner.iter().map(|s| s.saturating_mul(6)).collect();
    let whisper: Vec<_> = signal(230, 1600).iter().map(|s| s / 180).collect();
    mic[3300 * MS..].copy_from_slice(&whisper);
    db.append(
        "volume",
        vec![track("you", 0, &mic), track("partner", 0, &partner)],
    )
    .unwrap();
    let clean = decode(&db.playback_voice("volume", 0, 4900).unwrap()[0]);
    let clipped = 0..2300 * MS;
    assert!(mic[clipped.clone()].contains(&i16::MAX));
    let residual = energy(&clean[clipped.clone()]) / energy(&mic[clipped]);
    assert!(residual < 0.12, "Residual from clipping {residual}");
    assert_eq!(difference(&clean[3300 * MS..], &whisper), 0.);
}

#[test]
fn follows_fractional_delay_from_a_drifting_speaker_clock() {
    let dir = tempfile::tempdir().unwrap();
    let mut db = History::open(dir.path()).unwrap();
    create(&db, "drift", None);
    let partner = signal(712, 4700);
    let mut mic = vec![0i16; partner.len()];
    for (i, value) in mic.iter_mut().enumerate().skip(900) {
        let delay = 895. + 0.000035 * i as f32;
        let fraction = delay.fract();
        let j = i - delay as usize;
        *value = (0.35
            * (f32::from(partner[j]) * (1. - fraction) + f32::from(partner[j - 1]) * fraction))
            as i16;
    }
    db.append(
        "drift",
        vec![track("you", 0, &mic), track("partner", 0, &partner)],
    )
    .unwrap();
    let clean = decode(&db.playback_voice("drift", 0, 4700).unwrap()[0]);
    let residual = energy(&clean) / energy(&mic);
    assert!(residual < 0.01, "Echo energy with 35 ppm drift {residual}");
}
