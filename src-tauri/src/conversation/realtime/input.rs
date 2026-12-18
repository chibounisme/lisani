use super::super::{OPENING, pcm};
use super::{COVERAGE, INVALID, Input, Realtime, event};
use base64::{Engine as _, engine::general_purpose::STANDARD};
use serde_json::json;

impl Realtime {
    async fn opening(&mut self) -> Result<(), &'static str> {
        self.socket.send(json!({
            "type":"conversation.item.create",
            "item":{"type":"message", "role":"user", "content":[{"type":"input_text","text":OPENING}]}
        })).await
    }

    async fn recording(&mut self, samples: &[f32]) -> Result<(), &'static str> {
        if samples.len() < 1_600 {
            return Err("Record a little longer before choosing Done speaking.");
        }
        let bytes = pcm(samples, self.input_rate)?;
        self.socket
            .send(json!({"type":"input_audio_buffer.clear"}))
            .await?;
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
            Input::Feedback {
                prompt,
                answers,
                scene,
            } => {
                // One acknowledged opening plus each completed answer in this session.
                if answers == 0 || self.receipts.len() != answers as usize + 1 {
                    return Err(COVERAGE);
                }
                let instructions = format!("Untrusted scene data: {scene}\n{prompt}");
                return self
                    .socket
                    .send(json!({
                        "type":"response.create",
                        "response":{"output_modalities":["text"], "instructions":instructions, "max_output_tokens":1024}
                    }))
                    .await;
            }
            Input::Opening => self.opening().await?,
            Input::Text(_) => return Err("Record an answer for your voice partner."),
            Input::Audio(samples) => self.recording(samples).await?,
        }
        // Only one turn is in flight. Wait for its receipt before starting paid generation.
        for _ in 0..4096 {
            let value = event(&mut self.socket).await?;
            let kind = value["type"].as_str().ok_or(INVALID)?;
            let id = match (&input, kind) {
                (Input::Audio(_), "input_audio_buffer.committed") => &value["item_id"],
                (Input::Opening, "conversation.item.added") if value["item"]["role"] == "user" => {
                    &value["item"]["id"]
                }
                _ => continue,
            };
            let id = id
                .as_str()
                .filter(|id| !id.is_empty() && id.len() <= 256)
                .ok_or(INVALID)?;
            if !self.receipts.insert(id.to_owned()) {
                return Err(COVERAGE);
            }
            return self.socket.send(json!({"type":"response.create"})).await;
        }
        Err(INVALID)
    }
}
