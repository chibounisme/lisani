use super::{UNUSABLE, errors};
use crate::reviewer::request::Model;
use reqwest::StatusCode;
use serde_json::Value;
use std::collections::HashSet;

const TOOL_CALLS: usize = 8;

fn matches_model(model: Model, response: &Value) -> bool {
    let Some(value) = response["model"].as_str() else {
        return false;
    };
    value == model.name()
        || value.strip_prefix(model.name()).is_some_and(|suffix| {
            suffix.len() == 11
                && suffix.bytes().enumerate().all(|(i, b)| {
                    if matches!(i, 0 | 5 | 8) {
                        b == b'-'
                    } else {
                        b.is_ascii_digit()
                    }
                })
        })
}

#[derive(Default)]
pub(super) struct Exchange {
    responses: HashSet<String>,
    calls: HashSet<String>,
}

impl Exchange {
    pub(super) fn remaining(&self) -> usize {
        TOOL_CALLS.saturating_sub(self.calls.len())
    }
    pub(super) fn accept(&mut self, model: Model, response: &Value) -> bool {
        matches_model(model, response)
            && response["id"]
                .as_str()
                .is_some_and(|id| !id.is_empty() && self.responses.insert(id.to_owned()))
    }

    pub(super) fn next(
        &mut self,
        video: bool,
        response: &Value,
    ) -> Result<Option<String>, &'static str> {
        if response["status"] != "completed" || !response["error"].is_null() {
            return Err(errors::classify(StatusCode::OK, response));
        }
        let mut text = None;
        let mut pending = false;
        for item in response["output"].as_array().ok_or(UNUSABLE)? {
            match item["type"].as_str() {
                Some("reasoning") => {}
                Some("message") if item["role"] == "assistant" && item["status"] == "completed" => {
                    let content = item["content"].as_array().ok_or(UNUSABLE)?;
                    let mut value = String::new();
                    for item in content {
                        if item["type"] != "output_text" {
                            return Err(UNUSABLE);
                        }
                        value.push_str(item["text"].as_str().ok_or(UNUSABLE)?);
                    }
                    if item["phase"] == "commentary" {
                        continue;
                    }
                    if value.is_empty()
                        || text.is_some()
                        || (!item["phase"].is_null() && item["phase"] != "final_answer")
                    {
                        return Err(UNUSABLE);
                    }
                    text = Some(value);
                }
                Some("video_metadata_call" | "video_read_call") if video => {
                    let id = item["call_id"].as_str().ok_or(UNUSABLE)?;
                    if !(1..=64).contains(&id.len())
                        || self.remaining() == 0
                        || !self.calls.insert(id.to_owned())
                    {
                        return Err(UNUSABLE);
                    }
                    pending = true;
                }
                _ => return Err(UNUSABLE),
            }
        }
        if pending {
            Ok(None)
        } else {
            text.map(Some).ok_or(UNUSABLE)
        }
    }
}

pub(super) fn replay(
    body: &mut Value,
    response: &mut Value,
    results: Vec<Value>,
) -> Result<(), &'static str> {
    let history = body["input"].as_array_mut().ok_or(UNUSABLE)?;
    history.append(response["output"].as_array_mut().ok_or(UNUSABLE)?);
    history.extend(results);
    Ok(())
}
