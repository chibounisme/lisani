use crate::audio::{CLIP_LEVEL, FRAME, FRAME_MS, RATE};
use serde::Serialize;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub(super) struct Change {
    pub(super) start_ms: usize,
    pub(super) end_ms: usize,
    pub(super) semitones: f32,
}

// Take the first strong autocorrelation peak to avoid reporting a multiple of the period.
pub(super) fn estimate(samples: &[f32]) -> Option<(f32, f32)> {
    let mean = samples.iter().sum::<f32>() / samples.len() as f32;
    let mut falling = false;
    let mut previous = 1.0;
    for lag in 1..=RATE / 65 {
        let (mut cross, mut power) = (0.0, 0.0);
        for (&x, &y) in samples.iter().zip(&samples[lag..]) {
            let (a, b) = (x - mean, y - mean);
            cross += a * b;
            power += a * a + b * b;
        }
        if power < 0.0001 {
            return None;
        }
        let corr = 2.0 * cross / power;
        if lag > 1 && previous >= 0.83 && !falling && corr < previous {
            let hz = RATE as f32 / (lag - 1) as f32;
            return (hz <= 450.0).then_some((hz, previous));
        }
        falling = corr < previous;
        previous = corr;
    }
    None
}

fn semitones(from: f32, to: f32) -> f32 {
    12.0 * (to / from).log2()
}

fn median(hz: &mut [f32]) -> Option<f32> {
    let n = hz.len();
    if n < 6 {
        return None;
    }
    hz.sort_unstable_by(f32::total_cmp);
    Some((hz[(n - 1) / 2] + hz[n / 2]) / 2.0)
}

pub(super) fn change(samples: &[f32], levels: &[(usize, f32)]) -> Option<Change> {
    const HALF: usize = 300 / FRAME_MS;
    let end = levels.last()?.0 + 1;
    let start = end.checked_sub(2 * HALF)?;
    if start < levels.first()?.0 {
        return None;
    }
    let tail = &levels[levels.partition_point(|&(i, _)| i < start)..];
    let mut halves = [Vec::new(), Vec::new()];
    let mut previous = None;
    for &[(i, rms), (j, next_rms)] in tail.array_windows::<2>() {
        // Both frames of each 40 ms estimate must belong to the same voiced block.
        if j != i + 1 || j == start + HALF || rms.min(next_rms) < 0.003 {
            continue;
        }
        let window = &samples[i * FRAME..(j + 1) * FRAME];
        if window.iter().any(|s| s.abs() >= CLIP_LEVEL) {
            continue;
        }
        let Some((hz, strength)) = estimate(window) else {
            continue;
        };
        if strength < 0.90 {
            continue;
        }
        // Avoid bridging separate phrases or following an octave error.
        if let Some((at, last_hz)) = previous {
            if (i - at) * FRAME_MS > 160 || semitones(last_hz, hz).abs() > 6.0 {
                return None;
            }
        } else if (i - start) * FRAME_MS > 120 {
            return None;
        }
        previous = Some((i, hz));
        halves[(i - start) / HALF].push(hz);
    }
    if (end - (previous?.0 + 2)) * FRAME_MS > 120 {
        return None;
    }
    let movement = semitones(median(&mut halves[0])?, median(&mut halves[1])?);
    (movement.abs() <= 8.0).then_some(Change {
        start_ms: start * FRAME_MS,
        end_ms: end * FRAME_MS,
        semitones: (movement * 10.0).round() / 10.0,
    })
}
