pub(crate) mod echo;

use rubato::{Fft, FixedSync, Resampler, audioadapter_buffers::direct::InterleavedSlice};
use serde::Serialize;
use std::sync::atomic::AtomicBool;

use webrtc_vad::{SampleRate, Vad, VadMode};

pub const RATE: usize = 16_000;
pub const FRAME_MS: usize = 20;
pub const FRAME: usize = RATE * FRAME_MS / 1000;
pub const CLIP_LEVEL: f32 = 0.999;
const PER_MS: usize = RATE / 1000;

// Keep ten 20 ms decisions. A series of isolated clicks can otherwise add up to speech.
pub const VOICE_WINDOW: usize = 200 / FRAME_MS;

pub fn detected_speech_ms(frames: impl Iterator<Item = bool>) -> usize {
    let mut recent = 0u16;
    let mut detected = false;
    let mut duration = 0;
    for voiced in frames {
        recent = ((recent << 1) | u16::from(voiced)) & ((1 << VOICE_WINDOW) - 1);
        detected |= recent.count_ones() >= 3;
        duration += usize::from(voiced) * FRAME_MS;
    }
    if detected { duration } else { 0 }
}

pub fn clipping(peaks: usize, samples: usize) -> bool {
    peaks > samples / 100
}

pub struct Detector(Vad);

pub struct Frame {
    pub voiced: bool,
    pub rms: f32,
    pub clipped: usize,
}

impl Detector {
    pub fn new() -> Self {
        Self(Vad::new_with_rate_and_mode(
            SampleRate::Rate16kHz,
            VadMode::LowBitrate,
        ))
    }

    pub fn measure(&mut self, samples: &[f32; FRAME]) -> Result<Frame, &'static str> {
        let mut pcm = [0i16; FRAME];
        let mut power = 0.0;
        let mut clipped = 0;
        for (dest, &sample) in pcm.iter_mut().zip(samples) {
            *dest = (sample * i16::MAX as f32) as i16;
            clipped += usize::from(sample.abs() >= CLIP_LEVEL);
            power += sample * sample;
        }
        let rms = (power / FRAME as f32).sqrt();
        let detected = self
            .0
            .is_voice_segment(&pcm)
            .map_err(|_| "Speech timing unavailable.")?;
        Ok(Frame {
            voiced: detected && rms >= 0.0005,
            rms,
            clipped,
        })
    }
}

pub struct Clip {
    pub samples: Vec<f32>,
    pub interrupted: bool,
    pub input_changed: bool,
    pub cancelled: AtomicBool,
    pub speech_verified: AtomicBool,
    #[cfg(test)]
    pub frames: Vec<crate::camera::Frame>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Take {
    pub id: u32,
    pub duration_ms: usize,
    pub interrupted: bool,
    pub waveform: Vec<f32>,
}

pub fn resample(input: &[f32], rate: usize, target: usize) -> Result<Vec<f32>, &'static str> {
    let error = "Unable to convert this audio. Try another input.";
    let mut converter =
        Fft::<f32>::new(rate, target, 1024, 1, FixedSync::Both).map_err(|_| error)?;
    let source = InterleavedSlice::new(input, 1, input.len()).map_err(|_| error)?;
    let mut mono = converter
        .process_all(&source, input.len(), None)
        .map_err(|_| error)?
        .take_data();
    mono.truncate(input.len() * target / rate);
    Ok(mono)
}

impl Clip {
    pub fn from_input(
        input: Vec<f32>,
        rate: usize,
        interrupted: bool,
    ) -> Result<Self, &'static str> {
        if !(8000..=384_000).contains(&rate) || input.len() < rate / 5 {
            return Err("No usable audio yet. Check the microphone and try again.");
        }
        let samples = if rate == RATE {
            input
        } else {
            resample(&input, rate, RATE)?
        };
        Ok(Self {
            samples,
            interrupted,
            input_changed: false,
            cancelled: AtomicBool::new(false),
            speech_verified: AtomicBool::new(false),
            #[cfg(test)]
            frames: Vec::new(),
        })
    }

    pub fn duration_ms(&self) -> usize {
        self.samples.len().div_ceil(PER_MS)
    }

    pub fn summary(&self, id: u32) -> Take {
        let waveform = self
            .samples
            .chunks(self.samples.len().div_ceil(160))
            .map(|frame| {
                frame
                    .iter()
                    .map(|s| s.abs())
                    .fold(0.0, f32::max)
                    .clamp(0.0, 1.0)
            })
            .collect();
        Take {
            id,
            duration_ms: self.duration_ms(),
            interrupted: self.interrupted,
            waveform,
        }
    }

    pub fn slice(&self, start_ms: usize, end_ms: usize) -> Result<&[f32], &'static str> {
        if start_ms >= end_ms || end_ms > self.duration_ms() {
            return Err("The playback range is outside this take.");
        }
        Ok(&self.samples[start_ms * PER_MS..(end_ms * PER_MS).min(self.samples.len())])
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn three_voiced_frames_must_share_a_window_to_count_as_speech() {
        let reported =
            |index: usize| detected_speech_ms((0..40).map(|i| i == 0 || i == 4 || i == index));
        assert_eq!(reported(VOICE_WINDOW - 1), 3 * FRAME_MS);
        assert_eq!(reported(VOICE_WINDOW), 0);
        assert_eq!(
            detected_speech_ms((0..50).map(|i| i == 1 || (20..24).contains(&i))),
            5 * FRAME_MS
        );
    }

    #[test]
    fn a_long_pause_and_the_quiet_ending_remain_replayable() {
        let mut input = vec![0.0f32; 44_100 * 17];
        input[..44_100].fill(0.4);
        input[44_100 * 16..].fill(0.012);
        let clip = Clip::from_input(input, 44_100, false).unwrap();
        assert_eq!(clip.summary(8).duration_ms, 17_000);
        assert_eq!(clip.slice(1000, 16_000).unwrap().len(), 15 * RATE);
        assert!(
            clip.slice(16_050, 16_950)
                .unwrap()
                .iter()
                .all(|v| *v > 0.01)
        );
        assert!(clip.slice(800, 799).is_err());
        assert!(clip.slice(0, 17_001).is_err());
    }
}
