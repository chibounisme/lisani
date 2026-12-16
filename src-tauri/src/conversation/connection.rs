use super::{CLOSED, Input, Output, Partner, Reply, Route, gemini, realtime, text};
use super::{Turn, output::Event};
use crate::{audio::Clip, openai};
use std::{sync::atomic::Ordering, time::Duration};
use tauri::AppHandle;
use tauri::ipc::Channel;

pub(super) enum Connection {
    Spoken(realtime::Realtime),
    Gemini(gemini::Gemini),
    Dialogue(text::Dialogue),
}

impl Partner {
    async fn connect(&self, key: &str) -> Result<Connection, &'static str> {
        let prompt = &self.instructions;
        let setup = &self.setup;
        match self.route {
            Route::Realtime => {
                let client = realtime::openai(key, &setup.model, &setup.voice, prompt).await?;
                Ok(Connection::Spoken(client))
            }
            Route::Gemini => {
                let client = gemini::connect(key, &setup.voice, prompt, &setup.language).await?;
                Ok(Connection::Gemini(client))
            }
            Route::Text(_) => Ok(Connection::Dialogue(text::Dialogue::default())),
        }
    }

    pub(super) async fn respond(
        &mut self,
        app: &AppHandle,
        input: Input<'_>,
        output: &mut Output,
    ) -> Result<Reply, &'static str> {
        let secret = openai::conversation_key(
            app,
            self.route.provider(),
            self.setup.revision.ok_or(CLOSED)?,
            true,
        )?;
        let key = secret.as_str();
        // The isolated debug webview exercises the normal turn lifecycle without a provider.
        if cfg!(feature = "smoke") {
            self.connection = Some(Connection::Dialogue(text::Dialogue::default()));
            let line = if matches!(input, Input::Opening) {
                "Does Tuesday work for you?"
            } else {
                "How about Thursday?"
            };
            return Ok(Reply {
                text: line.into(),
                cost_usd: None,
            });
        }
        if self.connection.is_none() {
            self.connection = Some(self.connect(key).await?);
        }
        match self.connection.as_mut().ok_or(CLOSED)? {
            Connection::Spoken(client) => client.respond(input, output).await,
            Connection::Gemini(client) => client.respond(input, output).await,
            Connection::Dialogue(client) => {
                client
                    .respond(
                        &self.setup.model,
                        Some(key),
                        &self.instructions,
                        input,
                        output,
                    )
                    .await
            }
        }
    }
}

fn check(
    clip: Option<&Clip>,
    app: &AppHandle,
    credential: (openai::Provider, u32),
) -> Result<(), &'static str> {
    if clip.is_some_and(|clip| clip.cancelled.load(Ordering::Acquire)) {
        return Err(CLOSED);
    }
    openai::check_conversation_key(app, credential.0, credential.1)
}

pub(super) async fn request(
    app: &AppHandle,
    partner: &mut Partner,
    turn: &Turn,
    clip: Option<&Clip>,
    progress: Channel<Event>,
) -> Result<Reply, &'static str> {
    let input = match turn {
        Turn::Opening => Input::Opening,
        Turn::Text { text } => Input::Text(text),
        Turn::Audio { .. } => Input::Audio(&clip.ok_or(CLOSED)?.samples),
    };
    let mut output = Output::new(progress);
    let credential = (
        partner.route.provider(),
        partner.setup.revision.ok_or(CLOSED)?,
    );
    check(clip, app, credential)?;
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
                check(clip, app, credential)?;
                return result;
            }
            _ = interval.tick() => check(clip, app, credential)?,
        }
    }
}
