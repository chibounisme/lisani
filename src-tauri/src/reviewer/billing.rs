use super::request::Model;
use crate::history::usage::{self, Kind, Metrics, Tokens};
use serde::Deserialize;
use serde_json::Value;
use tauri::{AppHandle, Emitter};

#[derive(Deserialize)]
struct Usage {
    input_tokens: u32,
    output_tokens: u32,
    input_tokens_details: Details,
}

#[derive(Deserialize)]
struct Details {
    cached_tokens: u32,
    #[serde(default)]
    cache_write_tokens: u32,
    cache_write_tokens_details: Option<Writes>,
}

#[derive(Deserialize)]
struct Writes {
    ttl_30m_tokens: u32,
    ttl_12h_tokens: u32,
}

fn metrics(model: Model, response: &Value) -> Metrics {
    let mut row = Metrics {
        model: model.name().into(),
        kind: Kind::Review,
        duration_ms: 0,
        cost_usd: None,
        tokens: None,
        metering: None,
        active_ms: None,
        video_ms: None,
        answers: None,
    };
    let Ok(usage) = Usage::deserialize(&response["usage"]) else {
        return row;
    };
    let input = usage.input_tokens;
    let output = usage.output_tokens;
    let cached = usage.input_tokens_details.cached_tokens;
    let writes = usage.input_tokens_details.cache_write_tokens;
    if cached > input || writes > input - cached {
        return row;
    }
    row.tokens = Some(Tokens {
        input,
        output,
        cached,
        cache_write: Some(writes),
        ..Tokens::default()
    });
    let extended = match usage.input_tokens_details.cache_write_tokens_details {
        Some(w) if w.ttl_30m_tokens.checked_add(w.ttl_12h_tokens) == Some(writes) => {
            w.ttl_12h_tokens
        }
        None => 0,
        _ => return row,
    };
    let tier = match response["service_tier"].as_str() {
        Some("priority" | "fast") => 2.,
        Some("default") => 1.,
        _ => return row,
    };
    // Standard USD per million, 2026-12-26. Usage already includes media and reasoning.
    let (rate, read) = match model {
        Model::Astra => (8., 0.40),
        Model::Luna => (0.10, 0.01),
    };
    let long = input > 272_000;
    let ordinary = f64::from(input - cached - writes);
    let written = 1.25 * (f64::from(writes) + f64::from(extended));
    let input_cost =
        (rate * (ordinary + written) + read * f64::from(cached)) * if long { 2. } else { 1. };
    let output_cost = f64::from(output) * rate * 5. * if long { 1.5 } else { 1. };
    row.cost_usd = Some((input_cost + output_cost) * tier / 1_000_000.);
    row
}

pub(super) struct Ledger {
    parent: Option<i64>,
    continuing: bool,
    model: Model,
}

impl Ledger {
    pub fn new(parent: Option<i64>, model: Model) -> Self {
        Self {
            parent,
            model,
            continuing: false,
        }
    }

    pub async fn reserve(&mut self, app: &AppHandle) -> Option<i64> {
        let pending = metrics(self.model, &Value::Null);
        match usage::begin_review(app.clone(), self.parent, self.continuing, pending).await {
            Ok(Some((row, parent))) => {
                self.parent = Some(parent);
                self.continuing = true;
                let _ = app.emit_to("main", "usage-changed", ());
                Some(row)
            }
            Err(_) => {
                let _ = app.emit_to("main", "usage-error", ());
                None
            }
            Ok(None) => None,
        }
    }

    pub async fn finish(&self, app: &AppHandle, row: Option<i64>, response: &Value) {
        if let Some(id) = row {
            let measured = metrics(self.model, response);
            if usage::finish(app.clone(), id, measured).await.is_err() {
                let _ = app.emit_to("main", "usage-error", ());
            }
            let _ = app.emit_to("main", "usage-changed", ());
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn usage(input: u32) -> Value {
        json!({
            "service_tier":"default",
            "usage":{
                "input_tokens":input,
                "output_tokens":500,
                "input_tokens_details":{"cached_tokens":0,"cache_write_tokens":0},
                "output_tokens_details":{"reasoning_tokens":170}
            }
        })
    }

    fn cost(model: Model, data: &Value, expected: f64) {
        assert!((metrics(model, data).cost_usd.unwrap() - expected).abs() < 1e-10);
    }

    #[test]
    fn settings_compares_one_standard_request_including_astra_audio() {
        let example: Value =
            serde_json::from_str(include_str!("../../../src/settings/costExample.json")).unwrap();
        let mut data = usage(example["textInput"].as_u64().unwrap() as u32);
        data["usage"]["output_tokens"] = example["textOutput"].clone();
        cost(Model::Luna, &data, example["luna"].as_f64().unwrap());
        let billable_audio = example["minutes"].as_u64().unwrap() * 1200;
        data["usage"]["input_tokens"] =
            json!(example["textInput"].as_u64().unwrap() + billable_audio);
        cost(Model::Astra, &data, example["astra"].as_f64().unwrap());
    }

    #[test]
    fn prices_all_input_once_including_audio_and_reasoning_output() {
        cost(Model::Astra, &usage(3200), 0.0456);
        cost(Model::Luna, &usage(2000), 0.00045);
        cost(Model::Astra, &usage(272000), 2.196);
        cost(Model::Astra, &usage(272001), 4.382016);
        let mut data = usage(2000);
        data["service_tier"] = json!("priority");
        cost(Model::Luna, &data, 0.0009);
    }

    #[test]
    fn cache_writes_reads_and_output_are_disjoint() {
        let mut data = usage(3200);
        data["usage"]["input_tokens_details"] = json!({
            "cached_tokens":2000,"cache_write_tokens":600,
            "cache_write_tokens_details":{"ttl_30m_tokens":400,"ttl_12h_tokens":200}
        });
        cost(Model::Astra, &data, 0.0336);
        let tokens = metrics(Model::Astra, &data).tokens.unwrap();
        assert_eq!(
            (tokens.input, tokens.cached, tokens.cache_write),
            (3200, 2000, Some(600))
        );
        data["usage"]["input_tokens"] = json!(2599);
        assert!(metrics(Model::Astra, &data).tokens.is_none());
        data["usage"]["input_tokens"] = json!(3200);
        data["service_tier"] = json!("unknown");
        assert!(metrics(Model::Astra, &data).cost_usd.is_none());
        assert!(metrics(Model::Astra, &Value::Null).cost_usd.is_none());
    }
}
