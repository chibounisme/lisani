mod audio;
#[cfg(test)]
mod tests;

use reqwest::{Client, RequestBuilder, Response, multipart::Form, redirect::Policy};
use serde_json::{Value, json};
use std::time::Duration;

const KOKORO: &str =
    "Start Kokoro-FastAPI on 127.0.0.1:8880 with the af_heart voice, or choose a different voice.";
const POCKET: &str = "Start Pocket TTS on 127.0.0.1:8000, or choose a different voice.";
const INVALID: &str = "The local speech service returned audio Lisani couldn’t play.";

#[derive(Clone, Copy)]
enum Engine {
    Kokoro,
    Pocket,
}

impl Engine {
    fn select(name: &str, speed: f32) -> Result<Self, &'static str> {
        match name {
            "kokoro" if [0.8, 1.0, 1.2].contains(&speed) => Ok(Self::Kokoro),
            "pocket" if speed == 1.0 => Ok(Self::Pocket),
            _ => Err("Choose an available local voice and speed."),
        }
    }

    fn unavailable(self) -> &'static str {
        match self {
            Self::Kokoro => KOKORO,
            Self::Pocket => POCKET,
        }
    }

    fn probe(self) -> &'static str {
        match self {
            Self::Kokoro => "http://127.0.0.1:8880/v1/audio/voices",
            Self::Pocket => "http://127.0.0.1:8000/",
        }
    }

    fn recognizes(self, body: &[u8]) -> bool {
        match self {
            Self::Kokoro => serde_json::from_slice::<Value>(body).is_ok_and(|json| {
                json["voices"].as_array().is_some_and(|voices| {
                    voices
                        .iter()
                        .any(|v| v == "af_heart" || v["id"] == "af_heart")
                })
            }),
            Self::Pocket => std::str::from_utf8(body)
                .is_ok_and(|page| page.contains("Pocket TTS") && page.contains("/tts")),
        }
    }

    async fn check(self, mut response: Response) -> Result<(), &'static str> {
        let error = self.unavailable();
        if !response.status().is_success() {
            return Err(error);
        }
        let mut bytes = Vec::new();
        while let Some(chunk) = response.chunk().await.map_err(|_| error)? {
            if bytes.len() + chunk.len() > 65_536 {
                return Err(error);
            }
            bytes.extend_from_slice(&chunk);
        }
        if !self.recognizes(&bytes) {
            return Err(error);
        }
        Ok(())
    }

    async fn connect(self) -> Result<Client, &'static str> {
        let error = self.unavailable();
        let client = Client::builder()
            .no_proxy()
            .redirect(Policy::none())
            .connect_timeout(Duration::from_secs(2))
            .read_timeout(Duration::from_secs(20))
            .timeout(Duration::from_secs(60))
            .build()
            .map_err(|_| error)?;
        let probe = client
            .get(self.probe())
            .timeout(Duration::from_secs(4))
            .send()
            .await
            .map_err(|_| error)?;
        self.check(probe).await?;
        Ok(client)
    }

    fn request(self, client: &Client, text: &str, speed: f32) -> RequestBuilder {
        match self {
            Self::Kokoro => client
                .post("http://127.0.0.1:8880/v1/audio/speech")
                .json(&json!({
                    "model": "kokoro", "voice": "af_heart", "input": text, "speed": speed,
                    "response_format": "pcm", "stream": true, "return_download_link": false,
                    "ssml": false, "allow_voice_tags": false
                })),
            Self::Pocket => client
                .post("http://127.0.0.1:8000/tts")
                .multipart(Form::new().text("text", text.to_owned())),
        }
    }
}

pub async fn check_speaker(voice: &str, speed: f32) -> Result<(), &'static str> {
    Engine::select(voice, speed)?.connect().await.map(drop)
}

pub async fn speak(
    voice: &str,
    text: &str,
    speed: f32,
    emit: impl FnMut(&[u8], u32) -> Result<(), &'static str>,
) -> Result<(), &'static str> {
    let engine = Engine::select(voice, speed)?;
    if text.trim().is_empty()
        || text.len() > 4096
        || text.contains('\0')
        || crate::openai::contains_credential(text)
    {
        return Err("Choose a short reply without API keys.");
    }
    // Another app might have taken over the port while the provider was replying.
    let client = engine.connect().await?;
    let response = engine
        .request(&client, text, speed)
        .send()
        .await
        .map_err(|_| engine.unavailable())?;
    audio::play(engine, response, emit).await
}
