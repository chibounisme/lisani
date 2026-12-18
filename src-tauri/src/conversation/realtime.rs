use super::{
    Input, Output, Reply,
    feedback::{self, COVERAGE},
};
use base64::{Engine as _, engine::general_purpose::STANDARD};
use serde_json::{Value, json};
use socket::Socket;
use std::collections::HashSet;

mod input;
mod socket;
#[cfg(test)]
mod tests;
mod usage;

const INVALID: &str =
    "The partner sent an incomplete reply. Start a new conversation to try again.";
const FORMAT: &str = "The partner needs to support spoken replies and manual turns.";
const LONG: &str = "The partner’s reply was too long.";

pub(super) struct Realtime {
    socket: Socket,
    model: String,
    input_rate: u32,
    output_rate: u32,
    receipts: HashSet<String>,
}

pub(super) async fn connect(
    key: &str,
    model: &str,
    voice: &str,
    instructions: &str,
) -> Result<Realtime, &'static str> {
    let url = format!("wss://api.openai.com/v1/realtime?model={model}");
    let socket = Socket::connect(&url, key).await?;
    configure(socket, model, voice, instructions).await
}

fn rate(channel: &Value) -> Result<u32, &'static str> {
    let format = &channel["format"];
    match (format["type"].as_str(), format["rate"].as_u64()) {
        (Some("audio/pcm"), Some(rate @ 8_000..=48_000)) => Ok(rate as u32),
        _ => Err(FORMAT),
    }
}

async fn configure(
    mut socket: Socket,
    model: &str,
    voice: &str,
    instructions: &str,
) -> Result<Realtime, &'static str> {
    let created = event(&mut socket).await?;
    if created["type"] != "session.created" {
        return Err(FORMAT);
    }
    let mut session = json!({
        "type": "realtime", "instructions": instructions, "truncation": "disabled",
        "max_output_tokens": 1024, "output_modalities": ["audio"]
    });
    let format = json!({"type":"audio/pcm", "rate":24_000});
    session["audio"] = json!({
        "input":{"format":format, "turn_detection":null},
        "output":{"format":format, "voice":voice},
    });
    socket
        .send(json!({"type":"session.update", "session":session}))
        .await?;
    let updated = event(&mut socket).await?;
    let audio = &updated["session"]["audio"];
    if updated["type"] != "session.updated" || !audio["input"]["turn_detection"].is_null() {
        return Err(FORMAT);
    }
    let input_rate = rate(&audio["input"])?;
    let output_rate = rate(&audio["output"])?;
    if input_rate != 24_000 || output_rate != 24_000 {
        return Err(FORMAT);
    }
    Ok(Realtime {
        socket,
        model: model.to_owned(),
        input_rate,
        output_rate,
        receipts: HashSet::new(),
    })
}

async fn event(socket: &mut Socket) -> Result<Value, &'static str> {
    let value = socket.receive().await?;
    match value["type"].as_str() {
        Some("error") => return Err(failure(&value["error"])),
        Some("session.updated") if value["session"]["truncation"] != "disabled" => {
            return Err(COVERAGE);
        }
        Some("conversation.item.deleted" | "conversation.item.truncated") => return Err(COVERAGE),
        _ => {}
    }
    Ok(value)
}

fn failure(error: &Value) -> &'static str {
    match error["code"].as_str().or_else(|| error["type"].as_str()) {
        Some("invalid_api_key" | "authentication_error") => socket::KEY,
        Some("model_not_found" | "permission_denied") => socket::ACCESS,
        Some("rate_limit_exceeded" | "insufficient_quota" | "billing_hard_limit_reached") => {
            socket::LIMIT
        }
        Some("context_length_exceeded" | "conversation_too_long") => feedback::TOO_LONG,
        Some("input_audio_buffer_commit_empty") => {
            "Record a little longer before choosing Done speaking."
        }
        _ => INVALID,
    }
}

impl Realtime {
    pub(super) async fn respond(
        &mut self,
        input: Input<'_>,
        output: &mut Output,
    ) -> Result<Reply, &'static str> {
        let feedback = matches!(input, Input::Feedback { .. });
        self.submit(input).await?;
        let mut text = String::new();
        let previous_bytes = output.audio_bytes;
        let mut id = None;
        for _ in 0..4096 {
            let value = event(&mut self.socket).await?;
            let kind = value["type"].as_str().ok_or(INVALID)?;
            let response = &value["response"];
            if kind == "response.created" && id.is_none() {
                id = Some(response["id"].as_str().ok_or(INVALID)?.to_owned());
            } else if kind == "response.done" {
                let details = &response["status_details"];
                if response["status"] == "incomplete" {
                    return Err(match details["reason"].as_str() {
                        Some("max_output_tokens") => LONG,
                        Some("content_filter") => "OpenAI’s content filter stopped the reply.",
                        _ => INVALID,
                    });
                }
                if response["status"] != "completed" {
                    return Err(failure(&details["error"]));
                }
                if id.is_none()
                    || response["id"].as_str() != id.as_deref()
                    || (!feedback && output.audio_bytes == previous_bytes)
                    || (feedback && text.trim().is_empty())
                {
                    return Err(INVALID);
                }
                let (tokens, cost_usd) = usage::parse(&self.model, &response["usage"]);
                return Ok(Reply {
                    text,
                    assessment: None,
                    cost_usd,
                    tokens,
                });
            } else if matches!(
                kind,
                "response.output_audio.delta"
                    | "response.output_audio_transcript.delta"
                    | "response.output_text.delta"
            ) {
                if id.is_none()
                    || value["response_id"].as_str() != id.as_deref()
                    || (feedback && kind != "response.output_text.delta")
                {
                    return Err(INVALID);
                }
                let delta = value["delta"].as_str().ok_or(INVALID)?;
                if kind == "response.output_audio.delta" {
                    let bytes = STANDARD.decode(delta).map_err(|_| INVALID)?;
                    output.audio(&bytes, self.output_rate)?;
                } else {
                    text.push_str(delta);
                    if feedback {
                        if text.len() > 8192 {
                            return Err(LONG);
                        }
                    } else {
                        output.caption(&text)?;
                    }
                }
            }
        }
        Err(LONG)
    }
}
