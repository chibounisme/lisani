mod filter;

use super::{Chunk, History};
use crate::audio::RATE;
use base64::{Engine, engine::general_purpose::STANDARD};
use filter::{HOP, PAD, subtract};

const MS: usize = RATE / 1000;

impl History {
    pub(super) fn playback_voice(
        &mut self,
        id: &str,
        start: u64,
        end: u64,
    ) -> Result<Vec<Chunk>, &'static str> {
        if !(1..=120_000).contains(&end.saturating_sub(start)) || end > u64::from(u32::MAX) {
            return self.media(id, start, end, Some("you"));
        }

        // Anchor analysis windows to the call so a seek and a continuous listen agree.
        let hop = (HOP / MS) as u64;
        let first = start / hop * hop;
        let last = end.div_ceil(hop) * hop;
        let origin = first as i64 - (PAD / MS) as i64;
        let from = origin.max(0) as u64;
        let to = last + (PAD / MS) as u64;
        let Ok(mut voice) = self.media(id, from, to, Some("you")) else {
            return self.media(id, start, end, Some("you"));
        };
        let relevant = |c: &Chunk| c.at_ms < end && c.at_ms + c.duration_ms > start;
        if !voice.iter().any(relevant) {
            return self.media(id, start, end, Some("you"));
        }
        if let Ok(partner) = self.media(id, from, to, Some("partner"))
            && !partner.is_empty()
        {
            let size = (last - first) as usize * MS + 2 * PAD;
            let mic = render(&voice, origin, size);
            let reference = render(&partner, origin, size);
            if let Some(echo) = subtract(&mic, &reference) {
                for item in voice.iter_mut().filter(|c| relevant(c)) {
                    apply(item, &echo, origin, start, end);
                }
            }
        }
        voice.retain(relevant);
        Ok(voice)
    }
}

fn render(chunks: &[Chunk], origin: i64, size: usize) -> Vec<f32> {
    let mut audio = vec![0.; size];
    for chunk in chunks {
        let Ok(bytes) = STANDARD.decode(&chunk.data) else {
            continue;
        };
        let offset = (chunk.at_ms as i64 - origin) * MS as i64;
        let skip = (-offset).max(0) as usize;
        let start = offset.max(0) as usize;
        let samples = bytes
            .as_chunks::<2>()
            .0
            .iter()
            .take(chunk.duration_ms as usize * MS)
            .skip(skip);
        for (out, sample) in audio[start..].iter_mut().zip(samples) {
            *out = f32::from(i16::from_le_bytes(*sample)) / 32768.;
        }
    }
    audio
}

fn apply(chunk: &mut Chunk, echo: &[f32], origin: i64, start: u64, end: u64) {
    let Ok(mut bytes) = STANDARD.decode(&chunk.data) else {
        return;
    };
    let at = chunk.at_ms.max(start);
    let until = end.min(chunk.at_ms + chunk.duration_ms);
    let offset = (at as i64 - origin) as usize * MS;
    let skip = (at - chunk.at_ms) as usize * MS;
    let samples = bytes
        .as_chunks_mut::<2>()
        .0
        .iter_mut()
        .skip(skip)
        .take((until - at) as usize * MS);
    for (sample, &leak) in samples.zip(&echo[offset..]) {
        let value = i16::from_le_bytes(*sample);
        if value != 0 && leak != 0. {
            *sample = ((f32::from(value) - 32768. * leak).round() as i16).to_le_bytes();
        }
    }
    chunk.data = STANDARD.encode(bytes);
}
