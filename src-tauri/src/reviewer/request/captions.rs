use super::{Request, Turn};
use serde_json::Value;
use std::ops::Range;

pub(super) struct Span {
    bytes: Range<usize>,
    start: u64,
    end: u64,
}

impl Request {
    // Index only the archived captions. The request and model input contain no fragments.
    pub(in crate::reviewer) fn index_captions(&mut self, meta: &Value) {
        for (i, turn) in self.turns.iter_mut().enumerate() {
            if turn.speaker == "you" && turn.start_ms < self.end_ms && turn.end_ms > self.start_ms {
                turn.captions = turn.offsets(&meta["turns"][i]).unwrap_or_default();
            }
        }
    }
}

impl Turn {
    fn offsets(&self, saved: &Value) -> Option<Vec<Span>> {
        let parts = saved["fragments"].as_array()?;
        if parts.len() < 2 || saved.get("original").is_some() {
            return None;
        }
        let mut text = String::new();
        let mut spans = Vec::with_capacity(parts.len());
        for part in parts {
            let start = part["startMs"].as_u64()?;
            let end = part["endMs"].as_u64()?;
            let delta = part["text"].as_str()?;
            if delta.is_empty() || start >= end || start < self.start_ms || end > self.end_ms {
                return None;
            }
            let first = text.len();
            text.push_str(delta);
            spans.push(Span {
                bytes: first..text.len(),
                start,
                end,
            });
        }
        if text.trim() != self.text {
            return None;
        }
        let leading = text.len() - text.trim_start().len();
        for span in &mut spans {
            span.bytes.start = span.bytes.start.saturating_sub(leading);
            span.bytes.end = span.bytes.end.saturating_sub(leading);
        }
        Some(spans)
    }

    pub(in crate::reviewer) fn quote_time(&self, quote: &str) -> Option<[u64; 2]> {
        if quote.is_empty() || self.captions.is_empty() {
            return None;
        }
        let first = self.text.find(quote)?;
        let limit = first + quote.len();
        let (mut start, mut end) = (self.end_ms, self.start_ms);
        for part in &self.captions {
            if part.bytes.start >= limit {
                break;
            }
            if part.bytes.end > first {
                start = start.min(part.start);
                end = end.max(part.end);
            }
        }
        (start < end).then_some([start, end])
    }
}
