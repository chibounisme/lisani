use super::output::Event;
use super::{CLOSED, Input, Output, Partner, Reply, Route, realtime, text};
use crate::{audio::Clip, openai};
use std::{sync::atomic::Ordering, time::Duration};
use tauri::AppHandle;
use tauri::ipc::Channel;

pub(super) enum Connection {
    Spoken(Box<realtime::Realtime>),
    Dialogue(text::Dialogue),
}

impl Partner {
    async fn connect(&self, key: &str) -> Result<Connection, &'static str> {
        let prompt = &self.instructions;
        let setup = &self.setup;
        match self.route {
            Route::Realtime => {
                let client = realtime::connect(key, &setup.model, &setup.voice, prompt).await?;
                Ok(Connection::Spoken(Box::new(client)))
            }
            Route::Text => Ok(Connection::Dialogue(text::Dialogue::default())),
        }
    }

    pub(super) async fn respond(
        &mut self,
        app: &AppHandle,
        input: Input<'_>,
        output: &mut Output,
    ) -> Result<Reply, &'static str> {
        if matches!(input, Input::Opening)
            && self.route == Route::Text
            && crate::speech::speech_status().await != "ready"
        {
            return Err("English speech recognition is unavailable. Choose a voice model.");
        }
        let secret = openai::conversation_key(app, self.setup.revision, true)?;
        let key = secret.as_str();
        // The isolated debug webview exercises the normal turn lifecycle without a provider.
        if cfg!(feature = "smoke") {
            self.connection = Some(Connection::Dialogue(text::Dialogue::default()));
            let text = match input {
                Input::Opening => "Does Tuesday work for you?".into(),
                Input::Feedback { answers, .. } => serde_json::json!({
                    "language":"English",
                    "assessment":{
                        "answers":answers,
                        "clarity":{"rating":"yes","reason":"The request is clear.","evidence":[1]},
                        "relevance":{"rating":"yes","reason":"The reply addresses the offer.","evidence":[1]},
                        "goal":{"rating":"partly","reason":"The new time needs confirmation.","evidence":[1]}
                    },
                    "action":"Try offering a specific time when you ask to reschedule."
                }).to_string(),
                _ => "How about Thursday?".into(),
            };
            return Ok(Reply {
                text,
                ..Reply::default()
            });
        }
        if self.connection.is_none() {
            self.connection = Some(self.connect(key).await?);
        }
        match self.connection.as_mut().ok_or(CLOSED)? {
            Connection::Spoken(client) => client.respond(input, output).await,
            Connection::Dialogue(client) => {
                client.respond(key, &self.instructions, input, output).await
            }
        }
    }
}

fn check(clip: Option<&Clip>, app: &AppHandle, revision: u32) -> Result<(), &'static str> {
    if clip.is_some_and(|clip| clip.cancelled.load(Ordering::Acquire)) {
        return Err(CLOSED);
    }
    openai::check_conversation_key(app, revision)
}

pub(super) async fn request(
    app: &AppHandle,
    partner: &mut Partner,
    input: Input<'_>,
    clip: Option<&Clip>,
    progress: Channel<Event>,
) -> Result<Reply, &'static str> {
    let final_turn = matches!(input, Input::Feedback { .. });
    // Only the checked text from the final turn may reach the speaker.
    let mut output = Output::new((!final_turn).then_some(progress));
    let revision = partner.setup.revision;
    check(clip, app, revision)?;
    let work = async {
        let reply = partner.respond(app, input, &mut output).await?;
        output.finish().await?;
        Ok(reply)
    };
    tokio::pin!(work);
    let mut interval = tokio::time::interval(Duration::from_millis(80));
    loop {
        tokio::select! {
            result = &mut work => {
                check(clip, app, revision)?;
                return result;
            }
            _ = interval.tick() => check(clip, app, revision)?,
        }
    }
}
