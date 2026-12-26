mod conversation;
mod review;

use super::{INVALID, moments::Moment, phrases::Segment};
#[cfg(test)]
use crate::audio::Clip;
use crate::{audio::Take, camera::Frame};
use conversation::Conversation;
pub(super) use review::Review;
use serde::{Deserialize, Deserializer, Serialize};
#[cfg(test)]
use std::sync::atomic::Ordering;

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
pub(super) enum Language {
    English,
    Arabic,
    French,
    Spanish,
    Mixed,
    Unknown,
    #[serde(untagged)]
    Code(#[serde(deserialize_with = "language_code")] String),
}

fn language_code<'de, D: Deserializer<'de>>(input: D) -> Result<String, D::Error> {
    let code = String::deserialize(input)?;
    if code.len() != 2 || !code.bytes().all(|b| b.is_ascii_lowercase()) {
        return Err(serde::de::Error::custom(INVALID));
    }
    Ok(code)
}

// Serde also accepts positional arrays for structs. Saved metrics require named fields.
fn object<'de, T: Deserialize<'de>, D: Deserializer<'de>>(input: D) -> Result<Option<T>, D::Error> {
    let fields = serde_json::Map::deserialize(input)?;
    T::deserialize(serde_json::Value::Object(fields))
        .map(Some)
        .map_err(serde::de::Error::custom)
}

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Summary {
    pub(super) exercise: String,
    pub(super) follow_up: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub(super) language: Option<Language>,
    #[serde(
        default,
        deserialize_with = "object",
        skip_serializing_if = "Option::is_none"
    )]
    pub(super) conversation: Option<Conversation>,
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

impl Summary {
    pub(super) fn valid_conversation(&self) -> bool {
        self.conversation.as_ref().is_none_or(|c| c.includes(self))
    }
}

#[cfg(test)]
#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Save {
    pub(super) summary: Summary,
    pub(super) batch: Option<super::answers::Batch>,
    #[serde(default)]
    pub(super) phrases: Vec<Segment>,
    #[serde(default)]
    pub(super) moments: Vec<Moment>,
    #[serde(default)]
    pub(super) keep_camera: bool,
    #[serde(default, deserialize_with = "review::optional")]
    pub(super) review: Option<Review>,
    pub(super) audio_id: Option<u32>,
    pub(super) transcript: Option<String>,
    pub(super) reflection: Option<String>,
    pub(super) mark_ms: Option<u32>,
}

#[cfg(test)]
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
        if (s.signal.is_some() && (self.keep_camera || !self.moments.is_empty()))
            || s.exercise.is_empty()
            || !s.valid_conversation()
            || self.review.as_ref().is_some_and(|r| !r.valid_for(s))
            || (s.conversation.is_some()
                && clip
                    .is_some_and(|c| c.interrupted || !c.speech_verified.load(Ordering::Acquire)))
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
    pub(super) has_review: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub(super) listener: Option<String>,
}

pub(super) struct Stored {
    pub(super) spans: Option<String>,
    pub(super) review: Option<Review>,
    pub(super) wav: Option<Vec<u8>>,
    pub(super) transcript: Option<String>,
    pub(super) reflection: Option<String>,
    pub(super) mark_ms: Option<u32>,
    pub(super) interrupted: bool,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Details {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub(super) phrases: Option<Vec<Segment>>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub(super) moments: Vec<Moment>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub(super) frames: Vec<Frame>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub(super) selected_number: Option<u32>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub(super) answer_numbers: Vec<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub(super) review: Option<Review>,
    pub(super) take: Option<Take>,
    pub(super) audio_unavailable: bool,
    pub(super) transcript: Option<String>,
    pub(super) reflection: Option<String>,
    pub(super) mark_ms: Option<u32>,
}
