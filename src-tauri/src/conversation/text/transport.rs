use super::{BAD_REPLY, Dialogue, Endpoint};
use reqwest::{Client, RequestBuilder};
use serde_json::{Value, json};
use std::time::Duration;

const STATUS: &str = "http://127.0.0.1:11434/api/status";
const SHOW: &str = "http://127.0.0.1:11434/api/show";
const CHAT: &str = "http://127.0.0.1:11434/api/chat";
const OPENAI: &str = "https://api.openai.com/v1/responses";
const OPENROUTER: &str = "https://openrouter.ai/api/v1/chat/completions";
const PREPARE: &str = "Couldn’t prepare the request. Check your connection settings.";
const DISABLED: &str = "Disable cloud features in Ollama and restart it before practicing locally.";
const UPDATE: &str = "Update Ollama to a version that reports its cloud settings.";
const INSTALL: &str = "Install the selected local model in Ollama and try again.";
const OFFLINE: &str = "Start Ollama on this device and try again.";
const UNAVAILABLE: &str =
    "Ollama couldn’t complete the reply. Check the local model and available memory.";
const FAILED: &str =
    "No usable reply. The provider may have received your words. Check usage before retrying.";

#[cfg(test)]
#[derive(Default)]
pub(super) struct Mock {
    pub(super) replies: std::collections::VecDeque<(u16, Vec<u8>)>,
    pub(super) requests: Vec<reqwest::Request>,
}

pub(super) fn local(data: &Value) -> bool {
    ["remote_host", "remote_model"]
        .into_iter()
        .all(|field| data[field].is_null() || data[field] == "")
}

fn failure(url: &str, status: u16) -> &'static str {
    match (url, status) {
        (STATUS, 404) => UPDATE,
        (SHOW, 404) => INSTALL,
        (CHAT, _) => UNAVAILABLE,
        (STATUS | SHOW, _) => OFFLINE,
        (_, 401) => "The provider rejected the key. Reconnect it in Settings.",
        (_, 402 | 429) => "Check your provider’s balance and request limits before retrying.",
        (_, 403 | 404) => "This model isn’t available with your key and privacy settings.",
        _ => FAILED,
    }
}

impl Endpoint<'_> {
    pub(super) fn client(self) -> Result<Client, &'static str> {
        Client::builder()
            .https_only(!matches!(self, Self::Ollama))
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
        model: &str,
        body: &Value,
    ) -> Result<Value, &'static str> {
        let request = match endpoint {
            Endpoint::Openai(key) => client.post(OPENAI).bearer_auth(key),
            Endpoint::Openrouter { key, .. } => client.post(OPENROUTER).bearer_auth(key),
            Endpoint::Ollama => {
                // Check on every turn. The server may have restarted with cloud access enabled.
                let status = client.get(STATUS).timeout(Duration::from_secs(15));
                let status = self.exchange(client, status).await?;
                if status["cloud"]["disabled"] != true {
                    return Err(DISABLED);
                }
                let show = client
                    .post(SHOW)
                    .json(&json!({"model":model}))
                    .timeout(Duration::from_secs(10));
                let info = self.exchange(client, show).await?;
                if !local(&info)
                    || info["details"]["format"] != "gguf"
                    || !info["capabilities"]
                        .as_array()
                        .is_some_and(|list| list.iter().any(|item| item == "completion"))
                {
                    return Err(INSTALL);
                }
                client.post(CHAT).timeout(Duration::from_secs(100))
            }
        };
        self.exchange(client, request.json(body)).await
    }

    async fn exchange(
        &mut self,
        client: &Client,
        request: RequestBuilder,
    ) -> Result<Value, &'static str> {
        let request = request.build().map_err(|_| PREPARE)?;
        let url = request.url().as_str().to_owned();
        #[cfg(not(test))]
        let mut response = client
            .execute(request)
            .await
            .map_err(|_| failure(&url, 0))?;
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
            return Err(failure(&url, response.status().as_u16()));
        }
        let limit = if url == SHOW { 512_000 } else { 128_000 };
        let mut bytes = Vec::new();
        while let Some(chunk) = response.chunk().await.map_err(|_| failure(&url, 0))? {
            if bytes.len() + chunk.len() > limit {
                return Err(BAD_REPLY);
            }
            bytes.extend_from_slice(&chunk);
        }
        serde_json::from_slice(&bytes).map_err(|_| BAD_REPLY)
    }
}
