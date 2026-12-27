pub(super) mod intervals;
#[cfg(test)]
mod tests;

use super::{Measurement, Model, Request};
use crate::{
    openai,
    reviewer::{AUTH, STALE},
};
use intervals::{Span, intersects, merge, ranges, subtract};
use serde_json::Value;
use std::collections::HashSet;
use tauri::AppHandle;

fn span(item: &Value) -> Result<Span, &'static str> {
    let start = item["startMs"].as_u64().ok_or(STALE)?;
    let end = item["endMs"].as_u64().ok_or(STALE)?;
    (end > start).then_some([start, end]).ok_or(STALE)
}

pub(crate) struct Coverage {
    expected: Vec<Span>,
    previous: Vec<Span>,
}

impl Coverage {
    pub(crate) fn excluded(&self, req: &Request) -> Vec<Span> {
        subtract(&[[req.start_ms, req.end_ms]], &self.expected)
    }

    pub(crate) fn complete(&self, req: &Request, current: &[Span]) -> bool {
        if !req.complete || req.model == Model::Luna {
            return req.complete;
        }
        let reviewed = merge(self.previous.iter().chain(current).copied().collect());
        !self.expected.is_empty()
            && subtract(&self.expected, &reviewed).is_empty()
            && req
                .turns
                .iter()
                .filter(|t| t.speaker == "you")
                .all(|t| intersects(&self.expected, t.start_ms, t.end_ms))
    }
}

impl Request {
    pub(crate) async fn recheck(
        &self,
        app: &AppHandle,
        original: &Value,
    ) -> Result<(), &'static str> {
        let current = crate::history::archive::archive_open(app.clone(), self.call_id.clone())
            .await
            .map_err(|_| STALE)?;
        self.check_archive(&current).map_err(|_| STALE)?;
        if !self.unchanged(original, &current) {
            return Err(STALE);
        }
        openai::check_conversation_key(app, self.revision).map_err(|_| AUTH)
    }

    fn unchanged(&self, original: &Value, current: &Value) -> bool {
        [
            "/status",
            "/turns",
            "/review/checked",
            "/review/audioRanges",
            "/review/missing",
            "/gaps",
            "/measures",
            "/playbackMatches",
            "/ranges/you",
            "/ranges/partner",
            "/recoveredRanges/you",
            "/recoveredRanges/partner",
        ]
        .into_iter()
        .chain(self.video.then_some("/ranges/camera"))
        .all(|path| original.pointer(path) == current.pointer(path))
    }

    // Saved exclusions take precedence over timing hints sent by the UI.
    pub(crate) fn protect_media(&mut self, meta: &Value) -> Result<Coverage, &'static str> {
        let duration = self.duration_ms;
        let review = &meta["review"];
        let mut checked = ranges(&review["checked"], duration)?;
        let previous = ranges(&review["audioRanges"], duration)?;
        let playback = ranges(&meta["playbackMatches"], duration)?;
        let window = [self.start_ms, self.end_ms];
        if intersects(&checked, self.start_ms, self.end_ms)
            || !subtract(&previous, &checked).is_empty()
            || (!review["missing"].is_null()
                && !subtract(&[window], &ranges(&review["missing"], duration)?).is_empty())
        {
            return Err(STALE);
        }
        checked.push(window);
        self.complete &= meta["status"] == "complete"
            && self.turns.iter().any(|t| t.speaker == "partner")
            && self.turns.iter().all(|t| !t.text.trim().is_empty());
        let mut speech = HashSet::new();
        let mut protected = Vec::new();
        for item in meta["measures"].as_array().ok_or(STALE)? {
            let kind = item["kind"].as_str().ok_or(STALE)?;
            if !matches!(
                kind,
                "speech" | "mute" | "gap" | "overlap" | "clipping" | "quiet" | "cameraOff"
            ) {
                continue;
            }
            let [a, b] = span(item)?;
            if kind == "speech" {
                speech.insert((a, b));
            } else {
                protected.push((kind, a, b));
            }
        }
        for item in meta["gaps"].as_array().ok_or(STALE)? {
            let [a, b] = span(item)?;
            match item["track"].as_str() {
                Some("camera") if self.video => protected.push(("cameraOff", a, b)),
                Some("camera") => (),
                Some("you") => protected.push(("gap", a, b)),
                Some("partner") => self.complete = false,
                _ => return Err(STALE),
            }
        }
        if self.video {
            let camera = ranges(&meta["ranges"]["camera"], duration)?;
            for [a, b] in subtract(&[window], &camera) {
                protected.push(("cameraOff", a, b));
            }
        }
        self.measurements
            .retain(|m| m.kind != "speech" || speech.contains(&(m.start_ms, m.end_ms)));
        let mut known: HashSet<_> = self
            .measurements
            .iter()
            .map(|m| (m.kind.clone(), m.start_ms, m.end_ms))
            .collect();
        for (kind, start_ms, end) in protected {
            let end_ms = end.min(duration);
            if end_ms > start_ms && known.insert((kind.to_string(), start_ms, end_ms)) {
                self.measurements.push(Measurement {
                    kind: kind.into(),
                    start_ms,
                    end_ms,
                });
            }
        }
        self.complete &= !self.measurements.iter().any(|m| m.kind == "gap");
        let blocked = merge(
            self.measurements
                .iter()
                .filter(|m| matches!(m.kind.as_str(), "mute" | "gap"))
                .map(|m| [m.start_ms, m.end_ms])
                .collect(),
        );
        let mut expected = Vec::new();
        let mut context = Vec::new();
        for track in ["you", "partner"] {
            let listed = ranges(&meta["ranges"][track], duration)?;
            let recovered = ranges(&meta["recoveredRanges"][track], duration)?;
            let target = if track == "you" {
                subtract(&listed, &blocked)
            } else {
                listed
            };
            self.complete &= subtract(&target, &recovered).is_empty();
            if track == "you" {
                // Mixed speech stays audible. Only verified playback is silent in the upload.
                expected = subtract(&target, &playback);
            } else {
                context = target;
            }
        }
        let unrequested = subtract(&[[0, duration]], &merge(checked));
        if !unrequested.is_empty() {
            // Playback leakage can outlast the partner track. Both transcripts are already sent.
            context.extend(playback);
            for m in meta["measures"].as_array().ok_or(STALE)? {
                if m["kind"] == "mute" {
                    context.push(span(m)?);
                }
            }
            self.complete &= self.model == Model::Astra
                && subtract(&unrequested, &merge(context)).is_empty()
                && !unrequested
                    .iter()
                    .any(|[a, b]| intersects(&expected, *a, *b))
                && !self
                    .turns
                    .iter()
                    .any(|t| t.speaker == "you" && intersects(&unrequested, t.start_ms, t.end_ms));
        }
        Ok(Coverage { expected, previous })
    }
}
