use super::{INVALID, MODEL};
use serde::{Deserialize, Serialize};

#[derive(Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum Kind {
    Live,
    Opening,
    Answer,
    Feedback,
    Review,
    Test,
}

#[derive(Clone, Copy, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Tokens {
    pub input: u32,
    pub output: u32,
    pub cached: u32,
    pub audio_input: u32,
    pub audio_output: u32,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub cache_write: Option<u32>,
}

#[derive(Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Metering {
    pub voice_ms: u32,
    pub standby_ms: u32,
    pub video_ms: u32,
    pub reported: bool,
}

impl Metering {
    pub fn valid(&self) -> bool {
        self.voice_ms
            .checked_add(self.standby_ms)
            .is_some_and(|total| self.video_ms <= total)
    }
}

#[derive(Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Metrics {
    pub model: String,
    pub kind: Kind,
    pub duration_ms: usize,
    pub cost_usd: Option<f64>,
    pub tokens: Option<Tokens>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub metering: Option<Metering>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub active_ms: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub video_ms: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub answers: Option<u32>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Entry {
    pub(super) id: i64,
    pub(super) session_id: i64,
    pub(super) created_ms: i64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub(super) call_id: Option<String>,
    #[serde(flatten)]
    pub(super) metrics: Metrics,
}

impl Metrics {
    fn valid_duration(&self) -> bool {
        if let Some(meter) = &self.metering
            && (!matches!(self.kind, Kind::Live) || !meter.valid())
        {
            return false;
        }
        match (self.active_ms, self.video_ms, self.answers) {
            (Some(active), Some(video), Some(answers)) if self.model == MODEL => {
                self.tokens.is_none()
                    && self.cost_usd.is_some()
                    && video <= active
                    && self.duration_ms <= active as usize
                    && (matches!(self.kind, Kind::Live)
                        || matches!(self.kind, Kind::Test)
                            && answers == 0
                            && self.duration_ms == 0
                            && video == 0)
            }
            (None, None, None) if matches!(self.kind, Kind::Review) => {
                matches!(self.model.as_str(), "gpt-6.3-astra" | "gpt-6-luna")
                    && self.duration_ms == 0
                    && (self.cost_usd.is_none() || self.tokens.is_some())
            }
            (None, None, None) if self.model != MODEL => {
                !matches!(self.kind, Kind::Live)
                    && self.duration_ms <= 120_000
                    && (matches!(self.kind, Kind::Answer) || self.duration_ms == 0)
            }
            _ => false,
        }
    }
}

impl Entry {
    pub(super) fn validate(&self) -> Result<(), &'static str> {
        let metrics = &self.metrics;
        // IDs must round-trip through JS numbers. SQLite dates end at 9999-12-31.
        if !(1..1_i64 << 53).contains(&self.id)
            || !(1..=self.id).contains(&self.session_id)
            || !(0..253_402_300_800_000).contains(&self.created_ms)
            || metrics
                .cost_usd
                .is_some_and(|cost| !cost.is_finite() || cost.is_sign_negative())
            || !metrics.valid_duration()
            || metrics.tokens.is_some_and(|tokens| {
                tokens.cached > tokens.input
                    || tokens.cache_write.unwrap_or(0) > tokens.input - tokens.cached
                    || tokens.audio_input > tokens.input
                    || tokens.audio_output > tokens.output
            })
        {
            return Err(INVALID);
        }
        Ok(())
    }
}

#[test]
fn reported_and_local_durations_are_independent_and_checked_before_display() {
    let metrics: Metrics = serde_json::from_value(serde_json::json!({
        "model": MODEL, "kind":"live","durationMs":4_000,
        "activeMs":4_000, "videoMs":2_500, "answers":0, "costUsd":0.0135,
        "metering":{"voiceMs":15_000, "standbyMs":0, "videoMs":3_000, "reported":true},
    }))
    .unwrap();
    let mut entry = Entry {
        id: 1,
        session_id: 1,
        created_ms: 0,
        call_id: None,
        metrics,
    };
    entry.validate().unwrap();
    let saved = serde_json::to_value(&entry).unwrap();
    assert_eq!(saved["videoMs"], 2_500);
    assert_eq!(saved["metering"]["videoMs"], 3_000);
    assert_eq!(saved["metering"]["reported"], true);
    entry.metrics.metering.as_mut().unwrap().video_ms = 15_001;
    assert!(entry.validate().is_err());
}
