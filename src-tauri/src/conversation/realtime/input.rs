use super::super::{OPENING, pcm};
use super::{INVALID, Input, Realtime, event};
use base64::{Engine as _, engine::general_purpose::STANDARD};
use serde_json::json;

const MAX_TEXT: usize = 16_384;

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

    pub(super) async fn submit(&mut self, input: Input<'_>) -> Result<(), &'static str> {
        match input {
            Input::Opening => self.message(OPENING).await?,
            Input::Text(text) => self.message(text).await?,
            Input::Audio(samples) => self.recording(samples).await?,
        }
        if self.openai_model.is_none() {
            return Ok(());
        }
        // Only one turn is in flight. Wait for its receipt before starting paid generation.
        for _ in 0..4096 {
            let value = event(&mut self.socket).await?;
            let kind = value["type"].as_str().ok_or(INVALID)?;
            let id = match (&input, kind) {
                (Input::Audio(_), "input_audio_buffer.committed") => &value["item_id"],
                (Input::Opening | Input::Text(_), "conversation.item.added")
                    if value["item"]["role"] == "user" =>
                {
                    &value["item"]["id"]
                }
                _ => continue,
            };
            return id
                .as_str()
                .filter(|id| !id.is_empty())
                .map(|_| ())
                .ok_or(INVALID);
        }
        Err(INVALID)
    }
}
