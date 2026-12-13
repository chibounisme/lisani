use super::{CLOSED, Input, Output, Partner, Reply, Route, gemini, realtime, text};
use super::{Turn, output::Event};
use crate::{audio::Clip, local_voice, openai};
use std::{sync::atomic::Ordering, time::Duration};
use tauri::AppHandle;
use tauri::ipc::Channel;

pub(super) enum Connection {
    Spoken(realtime::Realtime),
    Gemini(gemini::Gemini),
    Dialogue(text::Dialogue),
}

impl Partner {
    async fn connect(
        &self,
        app: &AppHandle,
        key: Option<&str>,
    ) -> Result<Connection, &'static str> {
        let prompt = &self.instructions;
        let setup = &self.setup;
        match self.route {
            Route::Realtime => {
                let client =
                    realtime::openai(key.ok_or(CLOSED)?, &setup.model, &setup.voice, prompt)
                        .await?;
                Ok(Connection::Spoken(client))
            }
            Route::Local => {
                let server = local_voice::start(app).await?;
                Ok(Connection::Spoken(realtime::local(server, prompt).await?))
            }
            Route::Gemini => {
                let client =
                    gemini::connect(key.ok_or(CLOSED)?, &setup.voice, prompt, &setup.language)
                        .await?;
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
        if matches!(self.route, Route::Text(Some(_))) && self.setup.voice != "system" {
            local_voice::check_speaker(&self.setup.voice, self.setup.speed).await?;
        }
        let secret = self
            .route
            .provider()
            .map(|provider| {
                openai::conversation_key(app, provider, self.setup.revision.ok_or(CLOSED)?, true)
            })
            .transpose()?;
        let key = secret.as_ref().map(|s| s.as_str());
        if self.connection.is_none() {
            self.connection = Some(self.connect(app, key).await?);
        }
        match self.connection.as_mut().ok_or(CLOSED)? {
            Connection::Spoken(client) => client.respond(input, output).await,
            Connection::Gemini(client) => client.respond(input, output).await,
            Connection::Dialogue(client) => {
                let reply = client
                    .respond(&self.setup.model, key, &self.instructions, input, output)
                    .await?;
                if self.setup.voice != "system" {
                    local_voice::speak(
                        &self.setup.voice,
                        &reply.text,
                        self.setup.speed,
                        |pcm, rate| output.audio(pcm, rate),
                    )
                    .await?;
                }
                Ok(reply)
            }
        }
    }
}

fn check(
    clip: Option<&Clip>,
    app: &AppHandle,
    credential: Option<(openai::Provider, u32)>,
) -> Result<(), &'static str> {
    if clip.is_some_and(|clip| clip.cancelled.load(Ordering::Acquire)) {
        return Err(CLOSED);
    }
    if let Some((provider, revision)) = credential {
        openai::check_conversation_key(app, provider, revision)?;
    }
    Ok(())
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
    let credential = partner.route.provider().zip(partner.setup.revision);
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
