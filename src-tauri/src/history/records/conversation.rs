use super::{Language, Summary};
use crate::{audio::FRAME_MS, conversation::Rating};
use serde::{Deserialize, Serialize};

#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct Assessment {
    clarity: Rating,
    relevance: Rating,
    goal: Rating,
}

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Conversation {
    version: u8,
    model: String,
    difficulty: String,
    mode: String,
    pub(in crate::history) answers: u32,
    pub(in crate::history) recording_ms: u32,
    span_ms: u32,
    speech_ms: u32,
    gaps: u32,
    gap_ms: u32,
    #[serde(deserialize_with = "Option::deserialize")]
    words: Option<u32>,
    pitch_turns: u32,
    pitch_sum: u32,
    ending_turns: u32,
    ending_sum: i32,
    #[serde(
        default,
        deserialize_with = "super::object",
        skip_serializing_if = "Option::is_none"
    )]
    assessment: Option<Assessment>,
}

impl Conversation {
    pub(super) fn ratings(&self) -> Option<[Rating; 3]> {
        self.assessment
            .as_ref()
            .map(|a| [a.clarity, a.relevance, a.goal])
    }

    fn valid_timing(&self, answers: u32, recording_ms: u32, speech_ms: u32, gaps: u32) -> bool {
        let answers = u64::from(answers);
        let recording = u64::from(recording_ms);
        let speech = u64::from(speech_ms);
        let minimum_gap_ms = if gaps == self.gaps {
            u64::from(self.gap_ms)
        } else {
            u64::from(gaps) * 400
        };
        recording <= answers * 120_000
            && speech >= answers * 240
            && speech + minimum_gap_ms <= recording
            && speech >= (u64::from(gaps) + answers) * FRAME_MS as u64
            && speech.is_multiple_of(FRAME_MS as u64)
    }

    fn supports(&self, language: &Language) -> bool {
        let english = matches!(language, Language::English);
        let supported = match self.model.as_str() {
            // Older saved sessions retain their original model identifier.
            "gpt-live-1.2" | "gpt-realtime-2.1-mini" | "gpt-realtime-2.1" => true,
            "gpt-6-luna" => english,
            _ => false,
        };
        self.version == 1
            && supported
            && matches!(
                self.difficulty.as_str(),
                "gentle" | "everyday" | "challenging"
            )
            && matches!(self.mode.as_str(), "hold" | "manual" | "natural")
            && self.words.is_none_or(|words| {
                // Even one-byte words need a separator within a 64,000-byte transcript.
                english
                    && words >= self.answers
                    && u64::from(words) <= 32_000 * u64::from(self.answers)
            })
    }

    fn valid_totals(&self) -> bool {
        let gaps = u64::from(self.gaps);
        let gap_ms = u64::from(self.gap_ms);
        let speech = u64::from(self.speech_ms);
        let answers = u64::from(self.answers);
        let pitches = u64::from(self.pitch_turns);
        let endings = u64::from(self.ending_turns);
        // The same answer can support both ending measurements. Count its speech only once.
        let minimum_speech = 3000 * endings
            + 280 * pitches.saturating_sub(endings)
            + 240 * answers.saturating_sub(endings.max(pitches));
        self.answers > 0
            && self.span_ms <= self.recording_ms
            && u64::from(self.span_ms).is_multiple_of(FRAME_MS as u64)
            && speech + gap_ms <= u64::from(self.span_ms)
            && (gaps == 0) == (gap_ms == 0)
            && gap_ms >= 400 * gaps
            && gap_ms.is_multiple_of(FRAME_MS as u64)
            && pitches <= answers
            && u64::from(self.pitch_sum) <= 80 * pitches
            && u64::from(self.span_ms) >= 600 * pitches + 240 * (answers - pitches)
            && endings <= answers
            && speech >= minimum_speech
            && u64::from(self.ending_sum.unsigned_abs()) <= 100 * endings
    }

    pub(super) fn includes(&self, answer: &Summary) -> bool {
        let (Some(language), Some(duration), Some(speech), Some(gaps)) = (
            &answer.language,
            answer.duration_ms,
            answer.speech_ms,
            answer.gaps,
        ) else {
            return false;
        };
        // The selected clip is one of these answers. The remaining totals must also be possible.
        answer
            .exercise
            .strip_prefix("conversation-")
            .is_some_and(|id| !id.is_empty())
            && answer.signal.is_none()
            && (!answer.follow_up || self.answers > 1)
            && answer.wpm.is_none_or(|wpm| {
                matches!(language, Language::English) && duration >= 5000 && wpm > 0
            })
            && self.supports(language)
            && self.valid_totals()
            && duration <= self.recording_ms
            && speech <= self.speech_ms
            && gaps <= self.gaps
            && self.valid_timing(1, duration, speech, gaps)
            && self.valid_timing(
                self.answers - 1,
                self.recording_ms - duration,
                self.speech_ms - speech,
                self.gaps - gaps,
            )
    }
}
