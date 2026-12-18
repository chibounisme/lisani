use super::{BAD_REPLY, Dialogue};
use reqwest::Client;
use serde_json::Value;
use std::time::Duration;

const OPENAI: &str = "https://api.openai.com/v1/responses";
const PREPARE: &str = "Couldn’t prepare the request. Check your connection settings.";
const FAILED: &str =
    "No usable reply. OpenAI may have received your words. Check usage before retrying.";

#[cfg(test)]
#[derive(Default)]
pub(super) struct Mock {
    pub(super) replies: std::collections::VecDeque<(u16, Vec<u8>)>,
    pub(super) requests: Vec<reqwest::Request>,
}

fn failure(status: u16) -> &'static str {
    match status {
        401 => "OpenAI rejected the key. Check your key in Settings.",
        402 | 429 => "Check your OpenAI balance and request limits before retrying.",
        403 | 404 => "Check that your OpenAI project has access to this model.",
        _ => FAILED,
    }
}

pub(super) fn client() -> Result<Client, &'static str> {
    Client::builder()
        .https_only(true)
        .no_proxy()
        .redirect(reqwest::redirect::Policy::none())
        .retry(reqwest::retry::never())
        .connect_timeout(Duration::from_secs(8))
        .timeout(Duration::from_secs(45))
        .build()
        .map_err(|_| PREPARE)
}

impl Dialogue {
    pub(super) async fn send(
        &mut self,
        client: &Client,
        key: &str,
        body: &Value,
    ) -> Result<Value, &'static str> {
        let request = client
            .post(OPENAI)
            .bearer_auth(key)
            .json(body)
            .build()
            .map_err(|_| PREPARE)?;
        #[cfg(not(test))]
        let mut response = client.execute(request).await.map_err(|_| failure(0))?;
        #[cfg(test)]
        let mut response = {
            self.mock.requests.push(request);
            let (status, bytes) = self.mock.replies.pop_front().expect("unexpected request");
            tokio::task::yield_now().await;
            reqwest::Response::from(
                tauri::http::Response::builder()
                    .status(status)
                    .body(bytes)
                    .unwrap(),
            )
        };
        let status = response.status().as_u16();
        if !matches!(status, 200 | 400) {
            return Err(failure(status));
        }
        let limit = 128_000;
        let mut bytes = Vec::new();
        while let Some(chunk) = response.chunk().await.map_err(|_| failure(0))? {
            if bytes.len() + chunk.len() > limit {
                return Err(BAD_REPLY);
            }
            bytes.extend_from_slice(&chunk);
        }
        let data: Value = serde_json::from_slice(&bytes).map_err(|_| BAD_REPLY)?;
        if data["error"]["code"] == "context_length_exceeded" {
            return Err(super::feedback::TOO_LONG);
        }
        if status != 200 {
            return Err(failure(status));
        }
        Ok(data)
    }
}
