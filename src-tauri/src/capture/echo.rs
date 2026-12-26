mod path;
mod reference;
mod startup;

use crate::audio::{FRAME, RATE};
use path::EchoPath;
pub(super) use reference::Reference;
use sonora::{
    AudioProcessing, Config, StreamConfig,
    config::{EchoCanceller, EchoCanceller3Config, TransparentModeType},
};

const BLOCK: usize = RATE / 100;
// At 16 kHz AEC3's block framer and synthesis window each retain 64 samples.
pub(super) const DELAY: usize = 128;

#[derive(serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Playback {
    at_ms: i32,
    data: String,
}

pub(super) struct Canceller {
    processor: AudioProcessing,
    path: EchoPath,
    delayed: [f32; DELAY],
    mix: f32,
}

impl Canceller {
    pub(super) fn new() -> Box<Self> {
        let stream = StreamConfig::new(RATE as u32, 1);
        let config = Config {
            echo_canceller: Some(EchoCanceller {
                enforce_high_pass_filtering: false,
                transparent_mode: TransparentModeType::Hmm,
            }),
            ..Config::default()
        };
        // Once the local voice dominates, relax residual suppression so that
        // quieter sounds and interruptions survive simultaneous speech.
        let mut tuning = EchoCanceller3Config::default();
        let detector = &mut tuning.suppressor.dominant_nearend_detection;
        detector.enr_threshold = 0.85;
        detector.snr_threshold = 10.;
        detector.trigger_threshold = 4;
        let local = &mut tuning.suppressor.nearend_tuning;
        for mask in [&mut local.mask_lf, &mut local.mask_hf] {
            mask.enr_transparent = 2.75;
            mask.enr_suppress = 4.;
        }
        let processor = AudioProcessing::builder()
            .config(config)
            .echo_canceller3_config(tuning)
            .capture_config(stream)
            .render_config(stream)
            .build();
        Box::new(Self {
            processor,
            path: EchoPath::default(),
            delayed: [0.; DELAY],
            mix: 0.,
        })
    }

    pub(super) fn process(&mut self, input: &mut [f32; FRAME], render: &[f32; FRAME]) {
        let mut dry = [0.; FRAME];
        dry[..DELAY].copy_from_slice(&self.delayed);
        dry[DELAY..].copy_from_slice(&input[..FRAME - DELAY]);
        self.delayed.copy_from_slice(&input[FRAME - DELAY..]);
        let echo = self.path.detect(input, render, &mut dry);
        let mut out = [0.; BLOCK];
        for (n, part) in input.as_chunks_mut::<BLOCK>().0.iter_mut().enumerate() {
            let at = n * BLOCK;
            let reference = &render[at..at + BLOCK];
            let processed = self
                .processor
                .process_render_f32(&[reference], &mut [&mut out])
                .and_then(|_| self.processor.process_capture_f32(&[part], &mut [&mut out]));
            for (i, dst) in part.iter_mut().enumerate() {
                let original = dry[at + i];
                self.mix += (echo - self.mix).clamp(-1. / 80., 1. / 80.);
                *dst = if processed.is_ok() && out[i].is_finite() {
                    original + self.mix * (out[i] - original)
                } else {
                    original
                };
            }
        }
    }

    pub(super) fn finish(
        &mut self,
        mut tail: Vec<f32>,
        meter: &super::Meter,
        mut at: i64,
    ) -> Vec<f32> {
        let size = tail.len() + DELAY;
        tail.resize(size.next_multiple_of(FRAME), 0.);
        for frame in tail.as_chunks_mut::<FRAME>().0 {
            self.process(frame, &meter.reference(at));
            at += FRAME as i64;
        }
        tail.truncate(size);
        tail
    }
}

#[cfg(test)]
mod tests;
