mod pitch;

use crate::{
    audio::{Clip, Detector, FRAME, FRAME_MS, Frame, clipping, detected_speech_ms},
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

#[derive(Serialize, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Span {
    start_ms: usize,
    end_ms: usize,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Delivery {
    pub signal: Signal,
    speech_ms: usize,
    span_ms: usize,
    gaps: Vec<Span>,
    pitch_hz: Option<[u16; 2]>,
    pitch_change: Option<pitch::Change>,
    ending: Option<Ending>,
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
        span_ms: 0,
        gaps: vec![],
        pitch_hz: None,
        pitch_change: None,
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
            if !clip.input_changed
                && i % 5 == 0
                && let Some(window) = clip.samples.get(i * FRAME..(i + 2) * FRAME)
                && let Some((hz, _)) = pitch::estimate(window)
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
    let (Some(&(first, _)), Some(&(last, _))) = (levels.first(), levels.last()) else {
        return Ok(skip(Signal::NoSpeech));
    };
    let pitch_hz = (pitches.len() >= 12).then(|| {
        pitches.sort_unstable();
        [pitches[pitches.len() / 10], pitches[pitches.len() * 9 / 10]]
    });
    let (pitch_change, ending) = if clip.input_changed {
        (None, None)
    } else {
        (pitch::change(&clip.samples, &levels), ending(&levels))
    };
    if clip.cancelled.load(Ordering::Acquire) {
        return Err("Take discarded.");
    }
    Ok(Delivery {
        signal: Signal::Usable,
        speech_ms,
        span_ms: (last + 1 - first) * FRAME_MS,
        gaps: gaps(&speech),
        pitch_hz,
        pitch_change,
        ending,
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

#[tauri::command]
pub async fn delivery(
    state: tauri::State<'_, studio::SharedStudio>,
    id: u32,
) -> Result<Delivery, &'static str> {
    let clip = studio::lock(&state)?.clip(id)?;
    tauri::async_runtime::spawn_blocking(move || {
        let result = measure(&clip)?;
        if result.signal == Signal::Usable {
            clip.speech_verified.store(true, Ordering::Release);
        }
        Ok(result)
    })
    .await
    .map_err(|_| "Speech timing unavailable.")?
}

#[cfg(test)]
mod tests;
