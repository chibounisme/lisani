#[cfg(test)]
use crate::audio::Clip;
use crate::audio::Take;
use serde::{Deserialize, Serialize};
#[cfg(test)]
use std::sync::atomic::Ordering;

#[derive(Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(super) struct Segment {
    pub start_ms: usize,
    pub end_ms: usize,
    pub text: String,
}

const MAX_PHRASES: usize = 512;

fn aligned(phrases: &[Segment], duration_ms: usize) -> bool {
    (1..=MAX_PHRASES).contains(&phrases.len())
        && phrases.iter().all(|s| {
            s.start_ms < s.end_ms
                && s.end_ms <= duration_ms
                && !s.text.is_empty()
                && s.text.trim() == s.text
        })
        && phrases
            .windows(2)
            .all(|pair| pair[0].end_ms <= pair[1].start_ms)
}

#[cfg(test)]
pub(super) fn encode(
    clip: Option<&Clip>,
    text: Option<&str>,
    phrases: &[Segment],
) -> Option<String> {
    let clip = clip.filter(|c| !c.interrupted && c.speech_verified.load(Ordering::Acquire))?;
    let text = text?;
    if !aligned(phrases, clip.duration_ms()) {
        return None;
    }
    // Match every byte, including the single space between phrases.
    let mut remaining = text;
    for (i, phrase) in phrases.iter().enumerate() {
        if i > 0 {
            remaining = remaining.strip_prefix(' ')?;
        }
        remaining = remaining.strip_prefix(&phrase.text)?;
    }
    if !remaining.is_empty() {
        return None;
    }
    let spans: Vec<_> = phrases
        .iter()
        .map(|s| [s.start_ms, s.end_ms, s.text.len()])
        .collect();
    serde_json::to_string(&spans).ok()
}

pub(super) fn restore(
    spans: Option<&str>,
    text: Option<&str>,
    take: Option<&Take>,
) -> Option<Vec<Segment>> {
    let take = take.filter(|take| !take.interrupted)?;
    let mut remaining = text?;
    let spans: Vec<[usize; 3]> = serde_json::from_str(spans?).ok()?;
    if spans.len() > MAX_PHRASES {
        return None;
    }
    let mut phrases = Vec::with_capacity(spans.len());
    for [start_ms, end_ms, bytes] in spans {
        // The live transcript joins phrases with one space. Reject splits inside a UTF-8 character.
        if !phrases.is_empty() {
            remaining = remaining.strip_prefix(' ')?;
        }
        let (words, rest) = remaining.split_at_checked(bytes)?;
        remaining = rest;
        phrases.push(Segment {
            start_ms,
            end_ms,
            text: words.into(),
        });
    }
    (remaining.is_empty() && aligned(&phrases, take.duration_ms)).then_some(phrases)
}
