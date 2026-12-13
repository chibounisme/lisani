use crate::{
    audio::{Clip, Detector, FRAME, FRAME_MS, Frame, RATE, clipping, detected_speech_ms},
    studio,
};
use serde::Serialize;
use std::sync::atomic::Ordering;

#[derive(Serialize, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub enum Signal {
    Usable,
    Interrupted,
    NoSpeech,
    Clipping,
    Quiet,
}

#[derive(serde::Deserialize, Serialize, Debug, PartialEq)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Span {
    start_ms: usize,
    end_ms: usize,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Delivery {
    pub signal: Signal,
    speech_ms: usize,
    gaps: Vec<Span>,
    pitch_hz: Option<[u16; 2]>,
    ending: Option<Ending>,
}

impl Delivery {
    pub fn timing(&self) -> Option<(usize, Option<&Span>)> {
        if self.signal != Signal::Usable {
            return None;
        }
        // max_by_key returns the last match. Pick the first gap if two have the same length.
        let gap = self.gaps.iter().rev().max_by_key(|s| s.end_ms - s.start_ms);
        Some((self.speech_ms, gap))
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Ending {
    difference_db: i16,
    start_ms: usize,
    end_ms: usize,
}

fn gaps(speech: &[bool]) -> Vec<Span> {
    let mut result = Vec::new();
    let mut previous_end = None;
    for (i, &voiced) in speech.iter().enumerate() {
        if voiced {
            let time = i * FRAME_MS;
            if let Some(end) = previous_end
                && time - end >= 400
            {
                result.push(Span {
                    start_ms: end,
                    end_ms: time,
                });
            }
            previous_end = Some(time + FRAME_MS);
        }
    }
    result
}

pub fn signal(loudest: f32, clipped: usize, samples: usize, speech_ms: usize) -> Signal {
    if clipping(clipped, samples) {
        Signal::Clipping
    } else if loudest > 0.0 && loudest < 0.003 {
        Signal::Quiet
    } else if speech_ms < 240 {
        Signal::NoSpeech
    } else {
        Signal::Usable
    }
}

pub fn measure(clip: &Clip) -> Result<Delivery, &'static str> {
    let skip = |signal| Delivery {
        signal,
        speech_ms: 0,
        gaps: vec![],
        pitch_hz: None,
        ending: None,
    };
    if clip.interrupted {
        return Ok(skip(Signal::Interrupted));
    }
    let mut detector = Detector::new();
    let mut speech = Vec::with_capacity(clip.samples.len() / FRAME);
    let mut clipped = 0usize;
    let mut loudest = 0.0_f32;
    let mut levels = Vec::new();
    let mut pitches = Vec::new();
    for samples in clip.samples.as_chunks::<FRAME>().0 {
        if clip.cancelled.load(Ordering::Acquire) {
            return Err("Take discarded.");
        }
        let Frame {
            voiced,
            rms,
            clipped: peaks,
        } = detector.measure(samples)?;
        clipped += peaks;
        loudest = loudest.max(rms);
        if voiced {
            let i = speech.len();
            levels.push((i, rms));
            if i % 5 == 0
                && let Some(window) = clip.samples.get(i * FRAME..(i + 2) * FRAME)
                && let Some(hz) = pitch(window)
            {
                pitches.push(hz.round() as u16);
            }
        }
        speech.push(voiced);
    }
    let speech_ms = detected_speech_ms(speech.iter().copied());
    let quality = signal(loudest, clipped, clip.samples.len(), speech_ms);
    if quality != Signal::Usable {
        return Ok(skip(quality));
    }
    let pitch_hz = (pitches.len() >= 12).then(|| {
        pitches.sort_unstable();
        [pitches[pitches.len() / 10], pitches[pitches.len() * 9 / 10]]
    });
    Ok(Delivery {
        signal: Signal::Usable,
        speech_ms,
        gaps: gaps(&speech),
        pitch_hz,
        ending: ending(&levels),
    })
}

fn ending(levels: &[(usize, f32)]) -> Option<Ending> {
    if levels.len() < 150 {
        return None;
    }
    let tail = &levels[levels.len() - 30..];
    let end_ms = (tail.last()?.0 + 1) * FRAME_MS;
    let start_ms = tail.first()?.0 * FRAME_MS;
    if end_ms - start_ms > 1400 {
        return None;
    }
    let mean_power = |frames: &[(usize, f32)]| {
        frames.iter().map(|(_, v)| v * v).sum::<f32>() / frames.len() as f32
    };
    let previous = &levels[..levels.len() - 30];
    let difference_db = (10.0 * (mean_power(tail) / mean_power(previous)).log10()).round() as i16;
    Some(Ending {
        difference_db,
        start_ms,
        end_ms,
    })
}

// Take the first strong autocorrelation peak to avoid reporting a multiple of the period.
fn pitch(samples: &[f32]) -> Option<f32> {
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
        if lag > RATE / 450 && previous >= 0.83 && !falling && corr < previous {
            return Some(RATE as f32 / (lag - 1) as f32);
        }
        falling = corr < previous;
        previous = corr;
    }
    None
}

#[tauri::command]
pub async fn delivery(
    state: tauri::State<'_, studio::SharedStudio>,
    id: u32,
) -> Result<Delivery, &'static str> {
    let clip = studio::lock(&state)?.clip(id)?;
    tauri::async_runtime::spawn_blocking(move || measure(&clip))
        .await
        .map_err(|_| "Speech timing unavailable.")?
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn pitch_estimate_tracks_periodic_frames_and_skips_flat_input() {
        let tone = |frequency: f32| {
            (0..640)
                .map(|i| (i as f32 * std::f32::consts::TAU * frequency / RATE as f32).sin() * 0.15)
                .collect::<Vec<_>>()
        };
        for frequency in [95.0, 165.0, 240.0, 320.0] {
            assert!((pitch(&tone(frequency)).unwrap() - frequency).abs() < 4.0);
        }
        assert_eq!(pitch(&[0.2; 640]), None);
        assert_eq!(pitch(&[0.0; 640]), None);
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
        let quiet = Clip::from_input(vec![0.0; RATE * 2], RATE, false).unwrap();
        let result = measure(&quiet).unwrap();
        assert_eq!(result.signal, Signal::NoSpeech);
        assert!(result.gaps.is_empty());
        let lost = Clip::from_input(vec![0.3; RATE], RATE, true).unwrap();
        assert_eq!(measure(&lost).unwrap().signal, Signal::Interrupted);
    }
}
