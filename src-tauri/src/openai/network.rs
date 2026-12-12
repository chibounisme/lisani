use super::{CHANGED, Credentials, Purpose};
use reqwest::{Client, RequestBuilder, Response, multipart};
use serde_json::Value;
use std::time::Duration;

const API: &str = "https://api.openai.com/v1";
const FAILED: &str =
    "No usable reply. OpenAI may have received the request. Check usage before retrying.";
const LOOKUP: &str =
    "Couldn’t check the model. You can still choose a request after previewing it.";
const SETUP: &str = "Couldn’t prepare the OpenAI request. Nothing was sent.";

pub(super) enum Job {
    Lookup(Purpose),
    Transcribe(Vec<u8>),
    Coach(Value),
}

impl Job {
    fn build(self, client: &Client) -> Result<RequestBuilder, &'static str> {
        match self {
            Self::Lookup(purpose) => Ok(client.get(format!("{API}/models/{}", purpose.model()))),
            Self::Coach(body) => Ok(client.post(format!("{API}/responses")).json(&body)),
            Self::Transcribe(audio) => {
                let file = multipart::Part::bytes(audio)
                    .file_name("answer.wav")
                    .mime_str("audio/wav")
                    .map_err(|_| SETUP)?;
                let form = multipart::Form::new()
                    .text("model", Purpose::Transcribe.model())
                    .part("file", file);
                Ok(client
                    .post(format!("{API}/audio/transcriptions"))
                    .multipart(form))
            }
        }
    }
}

pub(super) async fn read(mut response: Response, lookup: bool) -> Result<Value, &'static str> {
    let failed = if lookup { LOOKUP } else { FAILED };
    match response.status().as_u16() {
        200 => {}
        401 => return Err("OpenAI denied authentication. Check your key and project access."),
        403 | 404 if lookup => {
            return Err(
                "Model information unavailable. A restricted key may still allow the actual request.",
            );
        }
        403 => return Err("OpenAI declined access. Check your project permissions and region."),
        404 => return Err("OpenAI couldn’t find this model for your project."),
        429 => return Err("Check your OpenAI billing or request limits before trying again."),
        _ => return Err(failed),
    }
    let mut bytes = Vec::new();
    while let Some(chunk) = response.chunk().await.map_err(|_| failed)? {
        if bytes.len() + chunk.len() > 128_000 {
            return Err(failed);
        }
        bytes.extend_from_slice(&chunk);
    }
    serde_json::from_slice(&bytes).map_err(|_| failed)
}

impl Credentials {
    pub(super) async fn send(
        &self,
        revision: u32,
        confirmed: bool,
        job: Job,
    ) -> Result<Value, &'static str> {
        let (key, _guard) = self.approve(revision, confirmed)?;
        if let Job::Coach(body) = &job
            && body["input"]
                .as_str()
                .is_some_and(|input| input.contains(key.as_str()))
        {
            return Err("Remove the API key from your text before sending.");
        }
        let lookup = matches!(job, Job::Lookup(_));
        let seconds = match job {
            Job::Lookup(_) => 15,
            Job::Coach(_) => 45,
            Job::Transcribe(_) => 130,
        };
        let client = Client::builder()
            .https_only(true)
            .no_proxy()
            .redirect(reqwest::redirect::Policy::none())
            .retry(reqwest::retry::never())
            .build()
            .map_err(|_| SETUP)?;
        let request = job
            .build(&client)?
            .timeout(Duration::from_secs(seconds))
            .bearer_auth(key.as_str())
            .build()
            .map_err(|_| SETUP)?;
        drop(key);
        if self.lock()?.status.revision != revision {
            return Err(CHANGED);
        }
        #[cfg(not(test))]
        let response = client.execute(request).await;
        #[cfg(test)]
        let response = self.mock.execute(request).await;
        let response = response.map_err(|_| if lookup { LOOKUP } else { FAILED })?;
        let result = read(response, lookup).await?;
        let vault = self.lock()?;
        if vault.status.revision != revision {
            return Err(CHANGED);
        }
        if let Some(text) = result["text"].as_str()
            && vault
                .key
                .as_ref()
                .is_some_and(|secret| text.contains(secret.as_str()))
        {
            return Err(FAILED);
        }
        Ok(result)
    }
}
