use super::{Input, OPENING, Output, Reply, pcm, realtime::Socket};
use base64::{Engine as _, engine::general_purpose::STANDARD};
use serde_json::{Value, json};

#[cfg(test)]
mod tests;
mod usage;

const URL: &str = "wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent";
const INVALID: &str = "Gemini didn’t send a complete spoken reply. Start a new conversation.";
const KEY: &str = "Check your Gemini API key and try again.";
const LIMIT: &str = "Check your Gemini billing or request limits before trying again.";

pub(super) struct Gemini {
    socket: Socket,
}

pub(super) async fn connect(
    key: &str,
    voice: &str,
    instructions: &str,
    language: &str,
) -> Result<Gemini, &'static str> {
    if key.is_empty() {
        return Err(KEY);
    }
    let socket = Socket::connect(URL, &[("x-goog-api-key", key)]).await?;
    configure(socket, voice, instructions, language).await
}

async fn configure(
    mut socket: Socket,
    voice: &str,
    instructions: &str,
    language: &str,
) -> Result<Gemini, &'static str> {
    let locale = match language {
        "English" => "en",
        "Arabic" => "ar",
        "French" => "fr",
        "Spanish" => "es",
        _ => return Err("Choose a supported language for Gemini."),
    };
    socket
        .send(json!({"setup":{
            "model":"models/gemini-4-live",
            "generationConfig":{
                "responseModalities":["AUDIO"],
                "maxOutputTokens":1024,
                "thinkingConfig":{"thinkingLevel":"MINIMAL"},
                "speechConfig":{
                    "languageCode":locale,
                    "voiceConfig":{"prebuiltVoiceConfig":{"voiceName":voice}}
                }
            },
            "systemInstruction":{"parts":[{"text":instructions}]},
            "outputAudioTranscription":{},
            "realtimeInputConfig":{"automaticActivityDetection":{"disabled":true}}
        }}))
        .await?;
    if !event(&mut socket).await?["setupComplete"].is_object() {
        return Err(
            "Gemini couldn’t start a voice session. Check the selected voice and model access.",
        );
    }
    Ok(Gemini { socket })
}

async fn event(socket: &mut Socket) -> Result<Value, &'static str> {
    let value = socket.receive().await?;
    if let Some(error) = value.get("error") {
        return Err(match (error["code"].as_u64(), error["status"].as_str()) {
            (Some(401), _) | (_, Some("UNAUTHENTICATED")) => KEY,
            (Some(403 | 404), _) | (_, Some("PERMISSION_DENIED" | "NOT_FOUND")) => {
                "Check that your project has access to Gemini 4 Live."
            }
            (Some(429), _) | (_, Some("RESOURCE_EXHAUSTED")) => LIMIT,
            _ => INVALID,
        });
    }
    if value.get("goAway").is_some() {
        return Err("This Gemini session is ending. Start a new conversation.");
    }
    Ok(value)
}

fn audio(data: &Value, output: &mut Output) -> Result<(), &'static str> {
    let mime = data["mimeType"].as_str().ok_or(INVALID)?;
    let mut fields = mime.split(';').map(str::trim);
    if fields.next() != Some("audio/pcm")
        || fields.any(|field| !matches!(field, "rate=24000" | "channels=1"))
    {
        return Err(INVALID);
    }
    let bytes = STANDARD
        .decode(data["data"].as_str().ok_or(INVALID)?)
        .map_err(|_| INVALID)?;
    output.audio(&bytes, 24_000)
}

impl Gemini {
    async fn message(&mut self, text: &str) -> Result<(), &'static str> {
        if text.trim().is_empty() || text.len() > 16_384 {
            return Err("Enter a short message for your partner.");
        }
        self.socket
            .send(json!({"clientContent":{
                "turns":[{"role":"user","parts":[{"text":text}]}],
                "turnComplete":true
            }}))
            .await
    }

    async fn recording(&mut self, samples: &[f32]) -> Result<(), &'static str> {
        let recording = pcm(samples, 16_000)?;
        self.socket
            .send(json!({"realtimeInput":{"activityStart":{}}}))
            .await?;
        for bytes in recording.chunks(3_200) {
            self.socket
                .send(json!({"realtimeInput":{"audio":{
                    "mimeType":"audio/pcm;rate=16000", "data":STANDARD.encode(bytes)
                }}}))
                .await?;
        }
        self.socket
            .send(json!({"realtimeInput":{"activityEnd":{}}}))
            .await
    }

    pub(super) async fn respond(
        &mut self,
        input: Input<'_>,
        output: &mut Output,
    ) -> Result<Reply, &'static str> {
        match input {
            Input::Opening => self.message(OPENING).await?,
            Input::Audio(samples) => self.recording(samples).await?,
            Input::Text(text) => self.message(text).await?,
        }
        let mut text = String::new();
        let previous_bytes = output.audio_bytes;
        let mut cost_usd = None;
        for _ in 0..4096 {
            let message = event(&mut self.socket).await?;
            let content = &message["serverContent"];
            if content["interrupted"] == true {
                return Err(INVALID);
            }
            if content["waitingForInput"] == true {
                if matches!(input, Input::Opening)
                    || output.audio_bytes != previous_bytes
                    || !text.is_empty()
                    || content.get("modelTurn").is_some()
                    || content.get("outputTranscription").is_some()
                    || content["interactionStatus"] == "IN_PROGRESS"
                {
                    return Err(INVALID);
                }
                return Ok(Reply {
                    text,
                    cost_usd: usage::cost(&message["usageMetadata"]),
                });
            }
            if let Some(parts) = content["modelTurn"]["parts"].as_array() {
                for part in parts {
                    if part["thought"] != true
                        && let Some(data) = part.get("inlineData")
                    {
                        audio(data, output)?;
                    }
                }
            }
            if let Some(caption) = content["outputTranscription"]["text"].as_str() {
                text.push_str(caption);
                output.caption(&text)?;
            }
            if (content["generationComplete"] == true || content["turnComplete"] == true)
                && let Some(usage) = message.get("usageMetadata")
            {
                cost_usd = usage::cost(usage);
            }
            if content["turnComplete"] == true && content["interactionStatus"] != "IN_PROGRESS" {
                if output.audio_bytes == previous_bytes {
                    return Err(INVALID);
                }
                return Ok(Reply { text, cost_usd });
            }
        }
        Err(INVALID)
    }
}
