use futures_util::{SinkExt, StreamExt};
use serde_json::Value;
use tokio::net::TcpStream;
use tokio_tungstenite::{
    MaybeTlsStream, WebSocketStream, connect_async_with_config,
    tungstenite::{
        Error, Message,
        client::IntoClientRequest,
        handshake::client::Request,
        http::header::{AUTHORIZATION, HeaderValue},
        protocol::WebSocketConfig,
    },
};
use zeroize::Zeroizing;

const MAX_MESSAGE: usize = 1_048_576;
const SETUP: &str = "Couldn’t prepare the voice connection. Check your settings.";
const CLOSED: &str = "The voice connection closed. Start a new conversation to try again.";
pub(super) const KEY: &str = "OpenAI rejected the API key. Check the key and project.";
pub(super) const ACCESS: &str = "Check that your project has access to the selected voice model.";
pub(super) const LIMIT: &str = "Check your OpenAI billing or request limits before trying again.";

fn request(url: &str, key: &str) -> Result<Request, &'static str> {
    if key.is_empty() {
        return Err(KEY);
    }
    let mut request = url.into_client_request().map_err(|_| SETUP)?;
    let uri = request.uri();
    match (uri.scheme_str(), uri.authority().map(|a| a.as_str())) {
        (Some("wss"), Some("api.openai.com")) => {}
        #[cfg(test)]
        (Some("ws"), Some(host))
            if uri.host() == Some("127.0.0.1")
                && !host.contains('@')
                && uri.port_u16().is_some_and(|p| p > 0) => {}
        _ => return Err(SETUP),
    }
    let bearer = Zeroizing::new(format!("Bearer {key}"));
    let mut value = HeaderValue::from_str(&bearer).map_err(|_| SETUP)?;
    value.set_sensitive(true);
    request.headers_mut().insert(AUTHORIZATION, value);
    Ok(request)
}

pub struct Socket(WebSocketStream<MaybeTlsStream<TcpStream>>);

impl Socket {
    pub async fn connect(url: &str, key: &str) -> Result<Self, &'static str> {
        let request = request(url, key)?;
        let config = WebSocketConfig::default()
            .max_message_size(Some(MAX_MESSAGE))
            .max_frame_size(Some(MAX_MESSAGE));
        let (socket, _) = connect_async_with_config(request, Some(config), true)
            .await
            .map_err(|error| match error {
                Error::Http(response) if response.status() == 401 => KEY,
                Error::Http(response) => match response.status().as_u16() {
                    403 | 404 => ACCESS,
                    429 => LIMIT,
                    _ => "OpenAI declined the voice connection.",
                },
                _ => "Couldn’t reach OpenAI. Check your connection.",
            })?;
        Ok(Self(socket))
    }

    pub async fn send(&mut self, value: Value) -> Result<(), &'static str> {
        let text = value.to_string();
        if text.len() > MAX_MESSAGE {
            return Err("The voice request was too large.");
        }
        self.0.send(Message::text(text)).await.map_err(|_| CLOSED)
    }

    pub async fn receive(&mut self) -> Result<Value, &'static str> {
        while let Some(Ok(message)) = self.0.next().await {
            match message {
                Message::Text(_) | Message::Binary(_) => {
                    return serde_json::from_slice(&message.into_data())
                        .map_err(|_| "OpenAI sent an unreadable reply.");
                }
                Message::Ping(_) | Message::Pong(_) => continue,
                _ => break,
            }
        }
        Err(CLOSED)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn credentials_only_go_to_fixed_hosts() {
        let url = "wss://api.openai.com/v1/realtime?model=gpt-realtime-2.1-mini";
        let req = request(url, "fictional").unwrap();
        assert!(req.headers()["authorization"].is_sensitive());
        assert_eq!(req.headers()["authorization"], "Bearer fictional");
        assert!(request(url, "a\r\nb").is_err());
        assert!(request(url, "").is_err());
        for invalid in [
            "wss://generativelanguage.googleapis.com/",
            "ws://api.openai.com/v1/realtime",
            "wss://api.openai.com@example.net/v1/realtime",
            "wss://api.openai.com.example.net/v1/realtime",
            "ws://127.0.0.1:0/v1/realtime",
            "ws://127.0.0.1:1234@example.net:80/v1/realtime",
            "ws://127.0.0.10:8080/v1/realtime",
        ] {
            assert!(request(invalid, "fictional").is_err());
        }
    }
}
