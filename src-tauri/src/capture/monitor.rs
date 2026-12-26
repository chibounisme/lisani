mod flush;

use super::{BANDS, Meter, echo, spectrum::Spectrum};
use crate::audio::{
    CLIP_LEVEL, Detector, FRAME, FRAME_MS, Frame, RATE, VOICE_WINDOW, clipping, detected_speech_ms,
};
use rubato::{Fft, FixedSync, Resampler, audioadapter_buffers::direct::InterleavedSlice};
use serde::Serialize;
use std::collections::VecDeque;

const UNAVAILABLE: &str = "Live speech detection is unavailable. Finish to review the recording.";
// A stalled webview must not build up a second, ever-growing copy of the recording.
const LIVE_FRAMES: usize = 500 / FRAME_MS;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Status {
    pub(super) recording_id: u32,
    pub(super) analyzed_ms: Option<usize>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub(super) captured_ms: Option<u64>,
    pub(super) level: f32,
    pub(super) levels: [f32; BANDS],
    pub(super) speech: bool,
    pub(super) clipping: bool,
    pub(super) interrupted: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub(crate) live: Option<crate::capture::Pcm>,
}

pub(super) struct Monitor {
    detector: Detector,
    spectrum: Spectrum,
    resampler: Option<Fft<f32>>,
    rate: usize,
    cursor: usize,
    released: usize,
    echo: Option<Box<echo::Canceller>>,
    at: i64,
}

impl Monitor {
    pub(super) fn new(rate: usize) -> Result<Self, &'static str> {
        let resampler = if rate == RATE {
            None
        } else {
            Some(Fft::new(rate, RATE, FRAME, 1, FixedSync::Output).map_err(|_| UNAVAILABLE)?)
        };
        let delay = resampler.as_ref().map_or(0, Resampler::output_delay);
        Ok(Self {
            detector: Detector::new(),
            spectrum: Spectrum::new(),
            resampler,
            rate,
            cursor: 0,
            released: 0,
            echo: None,
            at: -(delay as i64),
        })
    }

    pub(super) fn release(&mut self, input: &mut Vec<f32>, completed_ms: usize) {
        let end = (completed_ms * self.rate / 1000).min(self.released + self.cursor);
        if end > self.released {
            input.drain(..end - self.released);
            self.cursor -= end - self.released;
            self.released = end;
        }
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
            let active = self.echo.is_some() || meter.has_playback();
            // Allow one 40 ms render packet, one poll and clock jitter. Never
            // wait indefinitely for a stalled or disconnected playback tap.
            if active && input.len() - self.cursor < count + self.rate * 80 / 1000 {
                return Ok(());
            }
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
            let mut mono: [f32; FRAME] = mono.try_into().map_err(|_| UNAVAILABLE)?;
            let mut skip = 0;
            if active {
                if self.echo.is_none() {
                    skip = echo::DELAY;
                }
                self.echo
                    .get_or_insert_with(echo::Canceller::new)
                    .process(&mut mono, &meter.reference(self.at));
            }
            self.at += FRAME as i64;
            let frame = self.detector.measure(&mono)?;
            let levels = self.spectrum.measure(&mono);
            // Measure the microphone before resampling can hide clipped peaks.
            let offset = |index: usize| index * self.rate / (1000 / FRAME_MS) - self.released;
            let mut recent = meter.recent.lock().map_err(|_| UNAVAILABLE)?;
            if recent.count == 0
                && let Some(filter) = &self.resampler
            {
                recent.trim = filter.output_delay() / (RATE / 1000) * (RATE / 1000);
            }
            let range = offset(recent.count)..offset(recent.count + 1);
            recent.push(frame, input.get(range).ok_or(UNAVAILABLE)?);
            recent.levels = levels;
            if active {
                recent.cleaned_level = Some(mono.iter().map(|s| s.abs()).fold(0., f32::max));
            }
            if let Some(queue) = &mut recent.live {
                if queue.len() + FRAME - skip > LIVE_FRAMES * FRAME {
                    // Dropping samples would desynchronize the spoken answer and its review.
                    meter
                        .interrupted
                        .store(true, std::sync::atomic::Ordering::Release);
                    recent.live = None;
                    return Err(UNAVAILABLE);
                }
                queue.extend_from_slice(&mono[skip..]);
            }
        }
    }
}

#[derive(Default)]
pub(super) struct Recent {
    live: Option<Vec<f32>>,
    cleaned_level: Option<f32>,
    trim: usize,
    frames: VecDeque<Frame>,
    levels: [f32; BANDS],
    clipped: u16,
    count: usize,
    pub(super) failed: bool,
}

impl Recent {
    pub(super) fn new(live: bool) -> Self {
        Self {
            live: live.then(|| Vec::with_capacity(LIVE_FRAMES * FRAME)),
            ..Self::default()
        }
    }

    pub(super) fn take_live(&mut self) -> Result<Vec<f32>, &'static str> {
        if self.failed {
            return Err(UNAVAILABLE);
        }
        let queue = self.live.as_mut().ok_or(UNAVAILABLE)?;
        Ok(queue.split_off(0))
    }

    fn push(&mut self, frame: Frame, raw: &[f32]) {
        if self.frames.len() == VOICE_WINDOW {
            self.frames.pop_front();
        }
        let peaks = raw.iter().filter(|s| s.abs() >= CLIP_LEVEL).count();
        self.frames.push_back(frame);
        self.clipped = ((self.clipped << 1) | u16::from(clipping(peaks, raw.len())))
            & ((1 << VOICE_WINDOW) - 1);
        self.count += 1;
    }

    pub(super) fn status(&self, level: f32, interrupted: bool, recording_id: u32) -> Status {
        let speech = detected_speech_ms(self.frames.iter().rev().map(|f| f.voiced)) > 0;
        let usable = !self.failed && !interrupted;
        Status {
            live: None,
            recording_id,
            analyzed_ms: usable.then_some(self.count * FRAME_MS),
            captured_ms: None,
            level: self.cleaned_level.unwrap_or(level),
            levels: self.levels,
            interrupted,
            clipping: usable && self.clipped.count_ones() >= 3,
            speech: usable && speech,
        }
    }
}

#[test]
fn releasing_reviewed_audio_keeps_the_next_samples_on_the_same_clock() {
    for rate in [11025, 16_000, 44_100, 48_000] {
        let meter = Meter::new(true);
        let mut monitor = Monitor::new(rate).unwrap();
        let mut samples = Vec::new();
        for step in 1..=40 {
            samples.extend(vec![0.25; rate * step / 5 - rate * (step - 1) / 5]);
            monitor.update(&samples, &meter).unwrap();
            let mut recent = meter.recent.lock().unwrap();
            let frames = recent.take_live().unwrap();
            assert_eq!(frames.len() * 1000 / RATE, 200);
            assert_eq!(recent.count * FRAME_MS, step * 200);
            if step % 3 == 0 {
                monitor.release(&mut samples, step * 200);
                assert!(samples.is_empty());
            }
        }
    }
}

#[test]
fn live_audio_follows_the_resampled_monitor_clock_without_replaying_a_frame() {
    for rate in [16_000, 44_100, 48_000] {
        let meter = Meter::new(true);
        let mut monitor = Monitor::new(rate).unwrap();
        let samples = vec![0.5; rate];
        let mut streamed = Vec::new();
        for end in (rate / 10..=rate).step_by(rate / 10) {
            monitor.update(&samples[..end], &meter).unwrap();
            let mut recent = meter.recent.lock().unwrap();
            streamed.extend(recent.take_live().unwrap());
            assert_eq!(streamed.len(), recent.count * FRAME);
            assert!(recent.take_live().unwrap().is_empty());
        }
        assert_eq!(streamed.len(), RATE);
        assert!(
            streamed[RATE - FRAME..]
                .iter()
                .all(|s| (*s - 0.5).abs() < 0.01)
        );
    }
}
