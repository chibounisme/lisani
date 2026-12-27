mod clarification;
mod exchange;
#[cfg(test)]
mod exchange_tests;
mod language;
mod signal;
#[cfg(test)]
mod tests;
#[cfg(test)]
mod timing;
mod transcript;

use super::{Request, UNUSABLE, request::Model, video::Video};
use language::{clean, localized};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use std::collections::HashSet;

#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct Report {
    language: String,
    findings: Vec<Finding>,
    goal: Verdict,
    clarity: Verdict,
    relevance: Verdict,
}

#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
struct Finding {
    kind: String,
    turn_id: String,
    quote: String,
    evidence_id: String,
    evidence_quote: String,
    explanation: String,
    suggestion: String,
    strategy: String,
    movement: String,
    start_ms: u64,
    end_ms: u64,
}

#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
struct Verdict {
    rating: String,
    turn_id: String,
    quote: String,
    evidence_id: String,
    evidence_quote: String,
    reason: String,
}

impl Finding {
    fn supported(&mut self, req: &Request, audio: &[[u64; 2]], video: &Video) -> bool {
        let Some(turn) = req
            .turns
            .iter()
            .find(|t| t.id == self.turn_id && t.speaker == "you")
        else {
            return false;
        };
        let start = self.start_ms;
        let end = self.end_ms;
        if start >= end
            || start < req.start_ms
            || end > req.end_ms
            || start < turn.start_ms
            || end > turn.end_ms
            || !clean(&self.explanation, 360)
            || !clean(&self.suggestion, 360)
            || !clean(&self.quote, 240)
            || !transcript::anchored(&turn.text, &self.quote)
            || self.kind != "movement" && self.movement != "none"
            || self.kind != "clarity" && self.strategy != "none"
        {
            return false;
        }
        if self.kind != "wording" {
            self.suggestion.clear();
        }
        let timing = turn.quote_time(&self.quote);
        match self.kind.as_str() {
            "success" | "clarity" | "wording" => {
                if let Some([a, b]) = timing {
                    if a >= req.end_ms || b <= req.start_ms {
                        return false;
                    }
                    if a >= req.start_ms && b <= req.end_ms {
                        self.start_ms = a;
                        self.end_ms = b;
                    }
                }
                return self.supported_text(req, turn);
            }
            "repeat" | "restart" | "stretch" | "start" | "movement" => {
                // Speech timing comes from audio. Allow the same caption drift used in replay.
                if let Some([a, b]) = timing
                    && (a.saturating_sub(end) > 550 || start.saturating_sub(b) > 550)
                {
                    return false;
                }
            }
            _ => return false,
        }
        // For playback the app describes the observed sound or movement in its own language.
        self.explanation.clear();
        self.evidence_id.clear();
        self.evidence_quote.clear();
        req.model == Model::Astra
            && audio.iter().any(|[a, b]| *a <= start && *b >= end)
            && self.speech(req, video)
    }
}

pub(super) fn validate(
    req: &Request,
    text: &str,
    audio: &[[u64; 2]],
    video: &Video,
) -> Result<Value, &'static str> {
    let value: Value = serde_json::from_str(text).map_err(|_| UNUSABLE)?;
    let mut report = Report::deserialize(&value).map_err(|_| UNUSABLE)?;
    if report.findings.len() > 12 || serde_json::to_value(&report).map_err(|_| UNUSABLE)? != value {
        return Err(UNUSABLE);
    }
    if !clean(&report.language, 64)
        || !report.language.chars().any(|c| c.is_ascii_alphabetic())
        || !report
            .language
            .chars()
            .all(|c| c.is_ascii_alphabetic() || " -'()".contains(c))
    {
        report.language = "Unknown".into();
    }
    let complete = req.complete
        && req.turns.iter().all(|t| !t.text.trim().is_empty())
        && req.turns.iter().any(|t| t.speaker == "partner")
        && !req.measurements.iter().any(|m| m.kind == "gap");
    for (kind, verdict) in [
        ("goal", &mut report.goal),
        ("clarity", &mut report.clarity),
        ("relevance", &mut report.relevance),
    ] {
        verdict.check(req, complete, kind);
    }
    let mut seen = HashSet::new();
    report.findings.retain_mut(|f| {
        f.supported(req, audio, video)
            && seen.insert((f.turn_id.clone(), f.kind.clone(), f.start_ms, f.end_ms))
    });
    let mut result = serde_json::to_value(report).map_err(|_| UNUSABLE)?;
    result["videoFrames"] = json!(video.times);
    Ok(result)
}
