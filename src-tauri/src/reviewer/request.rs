mod captions;
mod scope;

pub(super) use scope::Coverage;
pub(super) use scope::intervals::{merge, subtract};

use super::INVALID;
use crate::{conversation::Scene, openai::contains_credential};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::HashSet;

#[derive(Clone, Copy, PartialEq, Eq, Deserialize)]
pub(super) enum Model {
    #[serde(rename = "gpt-6.3-astra")]
    Astra,
    #[serde(rename = "gpt-6-luna")]
    Luna,
}

impl Model {
    pub fn name(self) -> &'static str {
        match self {
            Self::Astra => "gpt-6.3-astra",
            Self::Luna => "gpt-6-luna",
        }
    }
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Request {
    pub(super) job_id: String,
    pub(super) call_id: String,
    pub(super) model: Model,
    pub(super) revision: u32,
    pub(super) language: String,
    pub(super) scene: Scene,
    pub(super) turns: Vec<Turn>,
    pub(super) start_ms: u64,
    pub(super) end_ms: u64,
    pub(super) duration_ms: u64,
    pub(super) video: bool,
    confirmed: bool,
    pub(super) complete: bool,
    pub(super) measurements: Vec<Measurement>,
    pub(super) usage_id: Option<i64>,
}

#[derive(Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(super) struct Turn {
    pub id: String,
    pub speaker: String,
    pub text: String,
    pub start_ms: u64,
    pub end_ms: u64,
    #[serde(skip)]
    captions: Vec<captions::Span>,
}

#[derive(Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(super) struct Measurement {
    pub start_ms: u64,
    pub end_ms: u64,
    pub kind: String,
}

pub(super) fn valid_id(id: &str) -> bool {
    (1..=96).contains(&id.len())
        && id.bytes().any(|byte| byte.is_ascii_alphanumeric())
        && id.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-')
        && !contains_credential(id)
}

impl Request {
    pub(super) fn validate(&self) -> Result<(), &'static str> {
        self.scene.validate()?;
        let valid_range = |a, b| a < b && b <= self.duration_ms;
        if !self.confirmed
            || !valid_id(&self.job_id)
            || !valid_id(&self.call_id)
            || !matches!(self.language.as_str(), "en" | "ar")
            || self.video && self.model != Model::Astra
            || !valid_range(self.start_ms, self.end_ms)
            || self.model == Model::Astra && self.end_ms - self.start_ms > 600_000
            || self.duration_ms >= (1 << 53)
            || self.usage_id.is_some_and(|n| !(1..1 << 53).contains(&n))
        {
            return Err(INVALID);
        }
        let mut ids = HashSet::new();
        let mut user = false;
        for turn in &self.turns {
            if !valid_id(&turn.id)
                || !ids.insert(&turn.id)
                || !matches!(turn.speaker.as_str(), "you" | "partner")
                || !valid_range(turn.start_ms, turn.end_ms)
                || contains_credential(&turn.text)
                || turn
                    .text
                    .chars()
                    .any(|c| c.is_control() && !c.is_whitespace())
            {
                return Err(INVALID);
            }
            user |= turn.speaker == "you";
        }
        if !user
            || self.measurements.iter().any(|m| {
                !valid_range(m.start_ms, m.end_ms)
                    || !matches!(
                        m.kind.as_str(),
                        "speech"
                            | "silence"
                            | "clipping"
                            | "quiet"
                            | "mute"
                            | "gap"
                            | "cameraOff"
                            | "repeat"
                            | "restart"
                            | "filler"
                            | "pause"
                            | "overlap"
                    )
            })
        {
            return Err(INVALID);
        }
        Ok(())
    }

    pub(super) fn check_archive(&self, meta: &Value) -> Result<(), &'static str> {
        let review = &meta["review"];
        let turns = meta["turns"].as_array().ok_or(INVALID)?;
        let scene = Scene::deserialize(&meta["scene"]).map_err(|_| INVALID)?;
        if meta["id"] != self.call_id
            || !matches!(meta["status"].as_str(), Some("complete" | "partial"))
            || meta["durationMs"] != self.duration_ms
            || self.usage_id != meta["usageId"].as_i64()
            || review["state"] != "pending"
            || review["model"] != self.model.name()
            || review["language"] != self.language
            || serde_json::to_value(scene).map_err(|_| INVALID)?
                != serde_json::to_value(&self.scene).map_err(|_| INVALID)?
            || turns.len() != self.turns.len()
            || turns.iter().zip(&self.turns).any(|(stored, t)| {
                stored["id"] != t.id
                    || stored["speaker"] != t.speaker
                    || stored["startMs"] != t.start_ms
                    || stored["endMs"] != t.end_ms
                    || stored["text"] != t.text
            })
            || self.video
                && (review["video"] != true
                    || meta["video"] != true
                    || meta["reviewVideo"] != true
                    || meta["trimmedTracks"]
                        .as_array()
                        .is_some_and(|v| v.iter().any(|t| t == "camera")))
        {
            return Err(INVALID);
        }
        Ok(())
    }
}
