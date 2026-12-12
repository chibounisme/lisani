use super::INVALID;
use crate::audio::{Clip, Take};
use serde::{Deserialize, Serialize};

#[derive(Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub(super) enum MeasurementIssue {
    Interrupted,
    Quiet,
    NoSpeech,
    Clipping,
    Unavailable,
}

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Summary {
    pub(super) exercise: String,
    pub(super) follow_up: bool,
    pub(super) duration_ms: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub(super) signal: Option<MeasurementIssue>,
    pub(super) speech_ms: Option<u32>,
    pub(super) gaps: Option<u32>,
    pub(super) wpm: Option<u32>,
    pub(super) ease: Option<u8>,
    pub(super) clarity: Option<u8>,
    pub(super) participation: Option<u8>,
    pub(super) expression: Option<u8>,
    pub(super) finding_words: Option<u8>,
    pub(super) reasoning: Option<u8>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Save {
    pub(super) summary: Summary,
    pub(super) audio_id: Option<u32>,
    pub(super) transcript: Option<String>,
    pub(super) reflection: Option<String>,
    pub(super) mark_ms: Option<u32>,
}

impl Save {
    pub(super) fn validate(&self, clip: Option<&Clip>) -> Result<(), &'static str> {
        let s = &self.summary;
        if let Some(signal) = &s.signal
            && (s.duration_ms.is_none()
                || s.speech_ms.is_some()
                || s.gaps.is_some()
                || s.wpm.is_some()
                || clip
                    .is_some_and(|c| c.interrupted != (*signal == MeasurementIssue::Interrupted)))
        {
            return Err(INVALID);
        }
        if s.exercise.is_empty()
            || s.exercise.len() > 32
            || !s
                .exercise
                .bytes()
                .all(|c| c.is_ascii_lowercase() || c == b'-')
            || s.speech_ms > s.duration_ms
            || self.audio_id.is_some() != clip.is_some()
            || clip.is_some_and(|c| Some(c.duration_ms() as u32) != s.duration_ms)
            || self
                .mark_ms
                .is_some_and(|m| clip.is_none_or(|c| m as usize >= c.duration_ms()))
            || self.transcript.as_ref().is_some_and(|t| t.len() > 64_000)
            || self.reflection.as_ref().is_some_and(|t| t.len() > 8_000)
            || [
                s.ease,
                s.clarity,
                s.participation,
                s.expression,
                s.finding_words,
                s.reasoning,
            ]
            .into_iter()
            .flatten()
            .any(|v| !(1..=3).contains(&v))
        {
            return Err(INVALID);
        }
        Ok(())
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Entry {
    pub(super) id: i64,
    pub(super) created_ms: i64,
    pub(super) summary: Option<Summary>,
    pub(super) has_audio: bool,
    pub(super) has_text: bool,
}

pub(super) struct Stored {
    pub(super) wav: Option<Vec<u8>>,
    pub(super) transcript: Option<String>,
    pub(super) reflection: Option<String>,
    pub(super) mark_ms: Option<u32>,
    pub(super) interrupted: bool,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Details {
    pub(super) take: Option<Take>,
    pub(super) transcript: Option<String>,
    pub(super) reflection: Option<String>,
    pub(super) mark_ms: Option<u32>,
}
