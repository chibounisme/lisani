use super::Playback;
use crate::{
    audio::{FRAME, RATE},
    capture::Meter,
};
use base64::{Engine, engine::general_purpose::STANDARD};
use std::collections::VecDeque;

const CHUNKS: usize = 12;
const MS: i64 = (RATE / 1000) as i64;
const MAX_BYTES: usize = 40 * 32;

struct Part {
    start: i64,
    samples: Vec<f32>,
}

impl Part {
    fn end(&self) -> i64 {
        self.start + self.samples.len() as i64
    }
}

#[derive(Default)]
pub(in crate::capture) struct Reference {
    parts: VecDeque<Part>,
    started: bool,
}

impl Meter {
    pub(crate) fn playback(&self, chunks: Vec<Playback>) {
        if !self.continuous || chunks.len() > CHUNKS {
            return;
        }
        let Ok(mut reference) = self.playback.lock() else {
            return;
        };
        for chunk in chunks {
            if chunk.data.len() > MAX_BYTES.div_ceil(3) * 4 {
                continue;
            }
            let Ok(bytes) = STANDARD.decode(chunk.data) else {
                continue;
            };
            if bytes.is_empty() || bytes.len() > MAX_BYTES || bytes.len() % 32 != 0 {
                continue;
            }
            let start = i64::from(chunk.at_ms) * MS;
            if reference
                .parts
                .back()
                .is_some_and(|last| start < last.end())
            {
                continue;
            }
            let samples: Vec<_> = bytes
                .as_chunks::<2>()
                .0
                .iter()
                .map(|b| i16::from_le_bytes(*b) as f32 / 32768.)
                .collect();
            reference.started |= samples.iter().any(|s| s.abs() > 0.001);
            if reference.parts.len() == CHUNKS {
                reference.parts.pop_front();
            }
            reference.parts.push_back(Part { start, samples });
        }
    }

    pub(in crate::capture) fn has_playback(&self) -> bool {
        self.continuous && self.playback.lock().is_ok_and(|r| r.started)
    }

    pub(in crate::capture) fn reference(&self, at: i64) -> [f32; FRAME] {
        let mut pcm = [0.; FRAME];
        let Ok(reference) = self.playback.lock() else {
            return pcm;
        };
        // Allow a little lead for the two device clocks. AEC3 estimates the
        // actual acoustic and output latency from the aligned samples.
        let start = at + 10 * MS;
        for part in &reference.parts {
            let first = part.start.max(start);
            let end = part.end().min(start + FRAME as i64);
            if first < end {
                let source = (first - part.start) as usize;
                let dest = (first - start) as usize;
                let n = (end - first) as usize;
                pcm[dest..dest + n].copy_from_slice(&part.samples[source..source + n]);
            }
        }
        pcm
    }
}
