use futures_util::{SinkExt, StreamExt};
use serde_json::Value;
use tokio::net::TcpStream;
use tokio_tungstenite::{
    MaybeTlsStream, WebSocketStream, connect_async_with_config,
    tungstenite::{
        Error, Message,
        client::IntoClientRequest,
        handshake::client::Request,
        http::header::{HeaderName, HeaderValue},
        protocol::WebSocketConfig,
    },
};

const MAX_MESSAGE: usize = 1_048_576;
const SETUP: &str = "Couldn’t prepare the voice connection. Check your settings.";
const CLOSED: &str = "The voice connection closed. Start a new conversation to try again.";
pub(super) const KEY: &str = "The voice provider rejected the API key. Check the key and project.";
pub(super) const ACCESS: &str = "Check that your project has access to the selected voice model.";
pub(super) const LIMIT: &str =
    "Check your provider’s billing or request limits before trying again.";

fn request(url: &str, headers: &[(&str, &str)]) -> Result<Request, &'static str> {
    let mut request = url.into_client_request().map_err(|_| SETUP)?;
    let uri = request.uri();
    match (uri.scheme_str(), uri.authority().map(|a| a.as_str())) {
        (Some("wss"), Some("api.openai.com" | "generativelanguage.googleapis.com")) => {}
        (Some("ws"), Some(host))
            if uri.host() == Some("127.0.0.1")
                && !host.contains('@')
                && uri.port_u16().is_some_and(|p| p > 0) => {}
        _ => return Err(SETUP),
    }
    for &(name, value) in headers {
        let name = HeaderName::from_bytes(name.as_bytes()).map_err(|_| SETUP)?;
        let mut value = HeaderValue::from_str(value).map_err(|_| SETUP)?;
        value.set_sensitive(true);
        request.headers_mut().insert(name, value);
    }
    Ok(request)
}

pub struct Socket(WebSocketStream<MaybeTlsStream<TcpStream>>);

impl Socket {
    pub async fn connect(url: &str, headers: &[(&str, &str)]) -> Result<Self, &'static str> {
        let request = request(url, headers)?;
        let local = request.uri().scheme_str() == Some("ws");
        let config = WebSocketConfig::default()
            .max_message_size(Some(MAX_MESSAGE))
            .max_frame_size(Some(MAX_MESSAGE));
        let (socket, _) = connect_async_with_config(request, Some(config), true)
            .await
            .map_err(|error| match error {
                Error::Http(response) if response.status() == 401 => KEY,
                _ if local => "Couldn’t connect. Check that llama-server is running on this port with an audio model.",
                Error::Http(response) => match response.status().as_u16() {
                    403 | 404 => ACCESS,
                    429 => LIMIT,
                    _ => "The provider declined the voice connection.",
                },
                _ => "Couldn’t reach the voice provider. Check your connection.",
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
                        .map_err(|_| "The voice provider sent an unreadable reply.");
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
        let req = request(url, &[("Authorization", "Bearer fictional")]).unwrap();
        assert!(req.headers()["authorization"].is_sensitive());
        assert!(request(url, &[("Authorization", "a\r\nb")]).is_err());
        for invalid in [
            "ws://api.openai.com/v1/realtime",
            "wss://api.openai.com@example.net/v1/realtime",
            "wss://api.openai.com.example.net/v1/realtime",
            "ws://127.0.0.1:0/v1/realtime",
            "ws://127.0.0.1:1234@example.net:80/v1/realtime",
            "ws://127.0.0.10:8080/v1/realtime",
        ] {
            assert!(request(invalid, &[]).is_err());
        }
    }
}
