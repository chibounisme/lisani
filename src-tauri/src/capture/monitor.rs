use super::{BANDS, Meter, NO_DEVICE, spectrum::Spectrum};
use crate::{
    audio::{
        CLIP_LEVEL, Detector, FRAME, FRAME_MS, Frame, RATE, VOICE_WINDOW, clipping,
        detected_speech_ms,
    },
    delivery::{Signal, signal},
};
use rubato::{Fft, FixedSync, Resampler, audioadapter_buffers::direct::InterleavedSlice};
use serde::Serialize;
use std::collections::VecDeque;

const BUFFER: usize = 12000 / FRAME_MS;
const UNAVAILABLE: &str = "Live speech detection is unavailable. Finish to review the recording.";

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Status {
    pub(super) recording_id: u32,
    pub(super) analyzed_ms: Option<usize>,
    pub(super) level: f32,
    pub(super) levels: [f32; BANDS],
    pub(super) speech: bool,
    pub(super) clipping: bool,
    pub(super) interrupted: bool,
}

pub(super) struct Monitor {
    detector: Detector,
    spectrum: Spectrum,
    resampler: Option<Fft<f32>>,
    rate: usize,
    cursor: usize,
}

impl Monitor {
    pub(super) fn new(rate: usize) -> Result<Self, &'static str> {
        let resampler = if rate == RATE {
            None
        } else {
            Some(Fft::new(rate, RATE, FRAME, 1, FixedSync::Output).map_err(|_| UNAVAILABLE)?)
        };
        Ok(Self {
            detector: Detector::new(),
            spectrum: Spectrum::new(),
            resampler,
            rate,
            cursor: 0,
        })
    }

    pub(super) fn update(&mut self, input: &[f32], meter: &Meter) -> Result<(), &'static str> {
        loop {
            let count = self
                .resampler
                .as_ref()
                .map_or(FRAME, Resampler::input_frames_next);
            let Some(raw) = input.get(self.cursor..self.cursor + count) else {
                return Ok(());
            };
            self.cursor += count;
            let converted;
            let mono = if let Some(resampler) = &mut self.resampler {
                let source = InterleavedSlice::new(raw, 1, count).map_err(|_| UNAVAILABLE)?;
                converted = resampler
                    .process(&source, None)
                    .map_err(|_| UNAVAILABLE)?
                    .take_data();
                converted.as_slice()
            } else {
                raw
            };
            let mono = mono.try_into().map_err(|_| UNAVAILABLE)?;
            let frame = self.detector.measure(mono)?;
            let levels = self.spectrum.measure(mono);
            // Measure the microphone before resampling can hide clipped peaks.
            let offset = |index: usize| index * self.rate / (1000 / FRAME_MS);
            let mut recent = meter.recent.lock().map_err(|_| UNAVAILABLE)?;
            let range = offset(recent.count)..offset(recent.count + 1);
            recent.push(frame, input.get(range).ok_or(UNAVAILABLE)?, mono);
            recent.levels = levels;
        }
    }
}

#[derive(Default)]
pub(super) struct Recent {
    frames: VecDeque<Frame>,
    levels: [f32; BANDS],
    clipped: u16,
    samples: VecDeque<f32>,
    count: usize,
    pub(super) failed: bool,
}

pub(crate) struct Window {
    pub samples: Vec<f32>,
    pub start: usize,
    pub end: usize,
    pub paused: bool,
}

impl Recent {
    fn push(&mut self, frame: Frame, raw: &[f32], mono: &[f32]) {
        if self.frames.len() == BUFFER {
            self.frames.pop_front();
            self.samples.drain(..FRAME);
        }
        let peaks = raw.iter().filter(|s| s.abs() >= CLIP_LEVEL).count();
        self.frames.push_back(frame);
        self.clipped = ((self.clipped << 1) | u16::from(clipping(peaks, raw.len())))
            & ((1 << VOICE_WINDOW) - 1);
        self.samples.extend(mono);
        self.count += 1;
    }

    pub(super) fn status(&self, level: f32, interrupted: bool, recording_id: u32) -> Status {
        let speech = detected_speech_ms(
            self.frames
                .iter()
                .rev()
                .take(VOICE_WINDOW)
                .map(|f| f.voiced),
        ) > 0;
        let usable = !self.failed && !interrupted;
        Status {
            recording_id,
            analyzed_ms: usable.then_some(self.count * FRAME_MS),
            level,
            levels: self.levels,
            interrupted,
            clipping: usable && self.clipped.count_ones() >= 3,
            speech: usable && speech,
        }
    }

    pub(super) fn snapshot(
        &self,
        start: usize,
        last: usize,
    ) -> Result<Option<Window>, &'static str> {
        if self.failed {
            return Err(UNAVAILABLE);
        }
        let oldest = self.count - self.frames.len();
        let start = if start < oldest {
            last.max(oldest)
        } else {
            start
        };
        let mut frames = self.frames.range(start - oldest..);
        let Some(first_voice) = frames.position(|f| f.voiced) else {
            return Ok(None);
        };
        let start = start + first_voice.saturating_sub(200 / FRAME_MS);
        let frames = self.frames.range(start - oldest..);
        let trailing = frames.clone().rev().take_while(|f| !f.voiced).count();
        let paused = trailing >= 500 / FRAME_MS;
        let end = self.count - trailing.saturating_sub(500 / FRAME_MS);
        if end <= last || end - start < 500 / FRAME_MS {
            return Ok(None);
        }
        let (mut peak, mut clipped) = (0.0f32, 0);
        let frames = frames.take(end - start);
        for frame in frames.clone() {
            peak = peak.max(frame.rms);
            clipped += frame.clipped;
        }
        let speech_ms = detected_speech_ms(frames.map(|frame| frame.voiced));
        if signal(peak, clipped, (end - start) * FRAME, speech_ms) != Signal::Usable {
            return Ok(None);
        }
        let samples = self
            .samples
            .range((start - oldest) * FRAME..(end - oldest) * FRAME)
            .copied()
            .collect();
        Ok(Some(Window {
            samples,
            start,
            end,
            paused,
        }))
    }
}

impl Meter {
    pub(super) fn snapshot(
        &self,
        start: usize,
        last: usize,
    ) -> Result<Option<Window>, &'static str> {
        self.recent
            .lock()
            .map_err(|_| NO_DEVICE)?
            .snapshot(start, last)
    }
}
