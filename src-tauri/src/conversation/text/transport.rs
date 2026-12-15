use super::{BAD_REPLY, Dialogue, Endpoint};
use reqwest::{Client, RequestBuilder};
use serde_json::Value;
use std::time::Duration;

const OPENAI: &str = "https://api.openai.com/v1/responses";
const OPENROUTER: &str = "https://openrouter.ai/api/v1/chat/completions";
const PREPARE: &str = "Couldn’t prepare the request. Check your connection settings.";
const FAILED: &str =
    "No usable reply. The provider may have received your words. Check usage before retrying.";

#[cfg(test)]
#[derive(Default)]
pub(super) struct Mock {
    pub(super) replies: std::collections::VecDeque<(u16, Vec<u8>)>,
    pub(super) requests: Vec<reqwest::Request>,
}

fn failure(status: u16) -> &'static str {
    match status {
        401 => "The provider rejected the key. Reconnect it in Settings.",
        402 | 429 => "Check your provider’s balance and request limits before retrying.",
        403 | 404 => "This model isn’t available with your key and privacy settings.",
        _ => FAILED,
    }
}

impl Endpoint<'_> {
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
}

impl Dialogue {
    pub(super) async fn send(
        &mut self,
        client: &Client,
        endpoint: Endpoint<'_>,
        body: &Value,
    ) -> Result<Value, &'static str> {
        let request = match endpoint {
            Endpoint::Openai(key) => client.post(OPENAI).bearer_auth(key),
            Endpoint::Openrouter { key, .. } => client.post(OPENROUTER).bearer_auth(key),
        };
        self.exchange(client, request.json(body)).await
    }

    async fn exchange(
        &mut self,
        client: &Client,
        request: RequestBuilder,
    ) -> Result<Value, &'static str> {
        let request = request.build().map_err(|_| PREPARE)?;
        #[cfg(not(test))]
        let mut response = client.execute(request).await.map_err(|_| failure(0))?;
        #[cfg(test)]
        let mut response = {
            let _ = client;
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
        if response.status() != 200 {
            return Err(failure(response.status().as_u16()));
        }
        let limit = 128_000;
        let mut bytes = Vec::new();
        while let Some(chunk) = response.chunk().await.map_err(|_| failure(0))? {
            if bytes.len() + chunk.len() > limit {
                return Err(BAD_REPLY);
            }
            bytes.extend_from_slice(&chunk);
        }
        serde_json::from_slice(&bytes).map_err(|_| BAD_REPLY)
    }
}
