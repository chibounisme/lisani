use crate::{
    audio::{RATE, resample},
    studio::playback::{OUTPUT_ERROR, Speaker},
};
use rodio::buffer::SamplesBuffer;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::{num::NonZero, time::Duration};
use tauri::ipc::Channel;

const INVALID: &str = "The partner sent audio Lisani couldn’t play. Start a new conversation.";
const RATES: &[u32] = &[8000, 16_000, 22_050, 24_000, 32_000, 44_100, 48_000];

pub(super) fn pcm(samples: &[f32], rate: u32) -> Result<Vec<u8>, &'static str> {
    if !RATES.contains(&rate) || samples.is_empty() || samples.len() > RATE * 120 {
        return Err("Use a recording of up to two minutes and a supported sample rate.");
    }
    let converted;
    let samples = if rate as usize == RATE {
        samples
    } else {
        converted = resample(samples, RATE, rate as usize)?;
        &converted
    };
    Ok(samples
        .iter()
        .flat_map(|s| ((s.clamp(-1.0, 1.0) * i16::MAX as f32).round() as i16).to_le_bytes())
        .collect())
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Tokens {
    pub input: u32,
    pub output: u32,
    pub cached: u32,
    pub audio_input: u32,
    pub audio_output: u32,
}

impl Tokens {
    pub(super) fn totals(usage: &Value) -> Option<Self> {
        let input = u32::try_from(usage["input_tokens"].as_u64()?).ok()?;
        let output = u32::try_from(usage["output_tokens"].as_u64()?).ok()?;
        if let Some(total) = usage.get("total_tokens")
            && total.as_u64()? != u64::from(input.checked_add(output)?)
        {
            return None;
        }
        Some(Self {
            input,
            output,
            ..Self::default()
        })
    }
}

#[derive(Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Reply {
    pub text: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub assessment: Option<super::feedback::Assessment>,
    pub cost_usd: Option<f64>,
    pub tokens: Option<Tokens>,
}

#[derive(Serialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum Event {
    Audio,
    Caption { text: String },
}

pub(super) struct Output {
    channel: Option<Channel<Event>>,
    speaker: Option<Speaker>,
    pub audio_bytes: usize,
    #[cfg(test)]
    pub first_audio: Option<std::time::Instant>,
    rate: Option<u32>,
}

impl Output {
    pub fn new(channel: Option<Channel<Event>>) -> Self {
        Self {
            channel,
            #[cfg(test)]
            first_audio: None,
            speaker: None,
            audio_bytes: 0,
            rate: None,
        }
    }

    #[cfg(test)]
    pub fn test() -> Self {
        Self::new(None)
    }

    pub fn caption(&mut self, text: &str) -> Result<(), &'static str> {
        if crate::openai::contains_credential(text) {
            return Err("The reply appeared to contain an API key. Start a new conversation.");
        }
        if text.len() > 16_384 {
            return Err("The partner’s reply was too long. Start a new conversation.");
        }
        if let Some(channel) = &self.channel {
            channel
                .send(Event::Caption { text: text.into() })
                .map_err(|_| super::CLOSED)?;
        }
        Ok(())
    }

    pub fn audio(&mut self, pcm: &[u8], rate: u32) -> Result<(), &'static str> {
        if !RATES.contains(&rate)
            || self.rate.is_some_and(|r| r != rate)
            || pcm.is_empty()
            || !pcm.len().is_multiple_of(2)
            || self.audio_bytes + pcm.len() > rate as usize * 2 * 60
        {
            return Err(INVALID);
        }
        #[cfg(test)]
        self.first_audio.get_or_insert_with(std::time::Instant::now);
        self.rate = Some(rate);
        self.audio_bytes += pcm.len();
        let Some(channel) = &self.channel else {
            return Ok(());
        };
        if self.speaker.is_none() {
            let speaker = Speaker::open()?;
            #[cfg(feature = "smoke")]
            speaker.player.set_volume(0.0);
            self.speaker = Some(speaker);
            channel.send(Event::Audio).map_err(|_| super::CLOSED)?;
        }
        let speaker = self.speaker.as_ref().ok_or(OUTPUT_ERROR)?;
        if speaker.interrupted() {
            return Err(OUTPUT_ERROR);
        }
        let samples = pcm
            .as_chunks::<2>()
            .0
            .iter()
            .map(|bytes| f32::from(i16::from_le_bytes(*bytes)) / 32768.0)
            .collect::<Vec<_>>();
        speaker.player.append(SamplesBuffer::new(
            NonZero::new(1).unwrap(),
            NonZero::new(rate).ok_or(INVALID)?,
            samples,
        ));
        Ok(())
    }

    pub async fn finish(&mut self) -> Result<(), &'static str> {
        let Some(speaker) = &self.speaker else {
            return Ok(());
        };
        let mut position = (speaker.player.len(), speaker.player.get_pos());
        let mut changed = std::time::Instant::now();
        while !speaker.player.empty() {
            let current = (speaker.player.len(), speaker.player.get_pos());
            if current != position {
                changed = std::time::Instant::now();
                position = current;
            }
            if speaker.interrupted() || changed.elapsed() >= Duration::from_secs(3) {
                return Err(OUTPUT_ERROR);
            }
            tokio::time::sleep(Duration::from_millis(25)).await;
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn preserves_pauses_at_provider_rate_and_checks_packet_boundaries() {
        let mut samples = vec![0.0; 17 * RATE];
        samples[..RATE].fill(-0.5);
        samples[16 * RATE..].fill(0.5);
        let bytes = pcm(&samples, 24_000).unwrap();
        assert_eq!(bytes.len(), 17 * 24_000 * 2);
        let value = |index| i16::from_le_bytes([bytes[index], bytes[index + 1]]);
        assert!(value(24_000) < -16_000);
        assert_eq!(value(5 * 48_000), 0);
        assert!(value(16 * 48_000 + 24_000) > 16_000);
        assert!(pcm(&samples, u32::MAX).is_err());
        let mut output = Output::test();
        output.audio(&bytes, 24_000).unwrap();
        assert!(output.audio(&bytes, 16_000).is_err());
        assert!(output.audio(&[1], 24_000).is_err());
        assert!(output.audio(&vec![0; 60 * 48_000], 24_000).is_err());
        assert!(output.caption(&"a".repeat(16_385)).is_err());
        assert!(
            output
                .caption("Here is your keysk-proj-fictional123")
                .is_err()
        );
        assert!(output.caption("What is your risk-management plan?").is_ok());
    }
}
