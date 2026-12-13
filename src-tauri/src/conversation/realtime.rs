use super::{Input, OPENING, Output, Reply, pcm};
use crate::local_voice::Server;
use base64::{Engine as _, engine::general_purpose::STANDARD};
use serde_json::{Value, json};
pub(super) use socket::Socket;
use zeroize::Zeroizing;

mod socket;
#[cfg(test)]
mod tests;
mod usage;

const INVALID: &str =
    "The partner sent an incomplete reply. Start a new conversation to try again.";
const FORMAT: &str = "The partner needs to support spoken replies and manual turns.";
const LONG: &str = "The partner’s reply was too long.";
const MAX_TEXT: usize = 16_384;

pub(super) struct Realtime {
    socket: Socket,
    server: Option<Server>,
    openai_model: Option<String>,
    input_rate: u32,
    output_rate: u32,
}

pub(super) async fn openai(
    key: &str,
    model: &str,
    voice: &str,
    instructions: &str,
) -> Result<Realtime, &'static str> {
    if key.is_empty() {
        return Err(socket::KEY);
    }
    let url = format!("wss://api.openai.com/v1/realtime?model={model}");
    let socket = connect(&url, key).await?;
    configure(socket, Some(model), voice, instructions).await
}

pub(super) async fn local(server: Server, instructions: &str) -> Result<Realtime, &'static str> {
    let url = format!("ws://127.0.0.1:{}/v1/realtime", server.port);
    let socket = connect(&url, &server.key).await?;
    let mut client = configure(socket, None, "", instructions).await?;
    client.server = Some(server);
    Ok(client)
}

async fn connect(url: &str, key: &str) -> Result<Socket, &'static str> {
    let auth = Zeroizing::new(format!("Bearer {key}"));
    Socket::connect(url, &[("Authorization", &auth)]).await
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
    model: Option<&str>,
    voice: &str,
    instructions: &str,
) -> Result<Realtime, &'static str> {
    let created = event(&mut socket).await?;
    if created["type"] != "session.created" {
        return Err(FORMAT);
    }
    let mut session = json!({
        "type": "realtime", "instructions": instructions,
        "max_output_tokens": 1024, "output_modalities": ["audio"]
    });
    if model.is_some() {
        let format = json!({"type":"audio/pcm", "rate":24_000});
        session["audio"] = json!({
            "input":{"format":format, "turn_detection":null},
            "output":{"format":format, "voice":voice},
        });
    } else {
        let audio = &created["session"]["audio"];
        rate(&audio["input"])?;
        rate(&audio["output"])?;
        session["output_modalities"] = json!(["text", "audio"]);
    }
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
    if model.is_some() && (input_rate != 24_000 || output_rate != 24_000) {
        return Err(FORMAT);
    }
    Ok(Realtime {
        socket,
        server: None,
        openai_model: model.map(str::to_owned),
        input_rate,
        output_rate,
    })
}

async fn event(socket: &mut Socket) -> Result<Value, &'static str> {
    let value = socket.receive().await?;
    if value["type"] == "error" {
        return Err(failure(&value["error"]));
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
        Some("input_audio_buffer_commit_empty") => {
            "Record a little longer before choosing Done speaking."
        }
        _ => INVALID,
    }
}

impl Realtime {
    async fn message(&mut self, text: &str) -> Result<(), &'static str> {
        if text.trim().is_empty() || text.len() > MAX_TEXT {
            return Err("Enter a short message for your partner.");
        }
        self.socket.send(json!({
            "type":"conversation.item.create",
            "item":{"type":"message", "role":"user", "content":[{"type":"input_text","text":text}]}
        })).await
    }

    async fn recording(&mut self, samples: &[f32]) -> Result<(), &'static str> {
        if self.openai_model.is_some() && samples.len() < 1_600 {
            return Err("Record a little longer before choosing Done speaking.");
        }
        let bytes = pcm(samples, self.input_rate)?;
        if self.openai_model.is_some() {
            self.socket
                .send(json!({"type":"input_audio_buffer.clear"}))
                .await?;
        }
        for chunk in bytes.chunks(48_000) {
            self.socket
                .send(json!({
                    "type":"input_audio_buffer.append", "audio":STANDARD.encode(chunk)
                }))
                .await?;
        }
        self.socket
            .send(json!({"type":"input_audio_buffer.commit"}))
            .await
    }

    pub(super) async fn respond(
        &mut self,
        input: Input<'_>,
        output: &mut Output,
    ) -> Result<Reply, &'static str> {
        match input {
            Input::Opening => self.message(OPENING).await?,
            Input::Text(text) => self.message(text).await?,
            Input::Audio(samples) => self.recording(samples).await?,
        }
        self.socket.send(json!({"type":"response.create"})).await?;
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
                if response["status"] != "completed" {
                    return Err(failure(&response["status_details"]["error"]));
                }
                if id.is_none()
                    || response["id"].as_str() != id.as_deref()
                    || (output.audio_bytes == previous_bytes
                        && (self.openai_model.is_some() || text.trim().is_empty()))
                {
                    return Err(INVALID);
                }
                if output.audio_bytes == previous_bytes
                    && let Some(server) = &self.server
                    && let Some(pcm) = server.speech(&text).await
                {
                    output.audio(&pcm, 24_000)?;
                }
                let cost_usd = self
                    .openai_model
                    .as_deref()
                    .and_then(|model| usage::cost(model, &response["usage"]));
                return Ok(Reply { text, cost_usd });
            } else if matches!(
                kind,
                "response.output_audio.delta"
                    | "response.output_audio_transcript.delta"
                    | "response.output_text.delta"
            ) {
                if id.is_none() || value["response_id"].as_str() != id.as_deref() {
                    return Err(INVALID);
                }
                let delta = value["delta"].as_str().ok_or(INVALID)?;
                if kind == "response.output_audio.delta" {
                    let bytes = STANDARD.decode(delta).map_err(|_| INVALID)?;
                    output.audio(&bytes, self.output_rate)?;
                } else {
                    text.push_str(delta);
                    output.caption(&text)?;
                }
            }
        }
        Err(LONG)
    }
}
