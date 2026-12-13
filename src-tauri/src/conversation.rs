mod connection;
mod gemini;
mod output;
pub mod pages;
mod realtime;
mod setup;
#[cfg(test)]
mod tests;
mod text;

use crate::{
    openai,
    studio::{self, SharedStudio, Studio},
};
use connection::Connection;
use output::{Event, Output, pcm};
use serde::{Deserialize, Serialize};
use setup::{Route, Scene, Setup};
use std::time::Duration;
use tauri::{AppHandle, State, ipc::Channel};
use tokio::sync::oneshot;

const OPENING: &str = "Ask me one short question to start the conversation. Speak as the listener. Skip introductions and leave my answer to me.";
const CLOSED: &str = "This conversation has ended.";
const BUSY: &str = "Finish the current turn first.";
const TIMEOUT: &str = "The partner took too long. Start a new conversation to try again.";

#[derive(Deserialize)]
#[serde(tag = "kind", rename_all = "camelCase", deny_unknown_fields)]
pub enum Turn {
    Opening,
    Audio { id: u32 },
    Text { text: String },
}

enum Input<'a> {
    Opening,
    Audio(&'a [f32]),
    Text(&'a str),
}

#[derive(Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Reply {
    pub text: String,
    pub cost_usd: Option<f64>,
}

struct Partner {
    setup: Setup,
    route: Route,
    instructions: String,
    connection: Option<Connection>,
}

pub struct Session {
    id: u32,
    preview: bool,
    pub(crate) recording: Option<u32>,
    partner: Option<Partner>,
    cancel: Option<oneshot::Sender<()>>,
}

impl Session {
    pub fn busy(&self) -> bool {
        self.cancel.is_some()
    }

    pub fn can_record(&self) -> bool {
        !self.preview
            && self
                .partner
                .as_ref()
                .is_some_and(|p| p.connection.is_some())
    }

    fn begin(studio: &mut Studio, partner: Partner, preview: bool) -> Result<u32, &'static str> {
        if studio.installing
            || studio.capturing()
            || studio.conversation.is_some()
            || studio.capture_before.is_some()
            || (!preview && !studio.in_practice)
        {
            return Err("Finish the current activity before starting a conversation.");
        }
        let id = studio
            .next_conversation
            .checked_add(1)
            .ok_or("Restart Lisani to continue.")?;
        studio.next_conversation = id;
        studio.conversation = Some(Box::new(Self {
            id,
            preview,
            recording: None,
            partner: Some(partner),
            cancel: None,
        }));
        Ok(id)
    }

    fn current(studio: &mut Studio, id: u32) -> Result<&mut Self, &'static str> {
        studio
            .conversation
            .as_deref_mut()
            .filter(|s| s.id == id)
            .ok_or(CLOSED)
    }

    fn take(&mut self, turn: &Turn) -> Result<(Partner, oneshot::Receiver<()>), &'static str> {
        let partner = self.partner.as_ref().ok_or(BUSY)?;
        match turn {
            Turn::Opening if partner.connection.is_none() => (),
            _ if partner.connection.is_none() || self.preview => return Err(CLOSED),
            Turn::Audio { id }
                if !matches!(partner.route, Route::Text(_)) && Some(*id) == self.recording => {}
            Turn::Text { text }
                if !text.trim().is_empty()
                    && text.len() <= 8192
                    && !openai::contains_credential(text) => {}
            _ => return Err("Choose a new answer from this conversation without any API keys."),
        }
        self.recording = None;
        let (cancel, end) = oneshot::channel();
        self.cancel = Some(cancel);
        Ok((self.partner.take().ok_or(BUSY)?, end))
    }
}

#[tauri::command]
pub fn begin_conversation(
    app: AppHandle,
    state: State<'_, SharedStudio>,
    setup: Setup,
    scene: Option<Scene>,
    confirmed: bool,
) -> Result<u32, &'static str> {
    if !confirmed {
        return Err("Confirm your conversation partner first.");
    }
    let route = setup.route()?;
    if let Some(provider) = route.provider() {
        openai::check_conversation_key(&app, provider, setup.revision.ok_or(CLOSED)?)?;
    }
    let instructions = setup.instructions(scene.as_ref())?;
    let partner = Partner {
        setup,
        route,
        instructions,
        connection: None,
    };
    let mut studio = studio::lock(&state)?;
    Session::begin(&mut studio, partner, scene.is_none())
}

#[tauri::command]
pub async fn conversation_reply(
    app: AppHandle,
    state: State<'_, SharedStudio>,
    id: u32,
    turn: Turn,
    progress: Channel<Event>,
) -> Result<Reply, &'static str> {
    let (mut partner, end, clip) = {
        let mut studio = studio::lock(&state)?;
        if studio.capturing() {
            return Err(BUSY);
        }
        let clip = if let Turn::Audio { id } = turn {
            let clip = studio.clip(id)?;
            if clip.interrupted || clip.duration_ms() > 120_000 {
                return Err("Choose an uninterrupted recording of up to two minutes.");
            }
            Some(clip)
        } else {
            None
        };
        let (partner, end) = Session::current(&mut studio, id)?.take(&turn)?;
        (partner, end, clip)
    };
    let result = tokio::select! {
        biased;
        _ = end => Err(CLOSED),
        _ = tokio::time::sleep(Duration::from_secs(150)) => Err(TIMEOUT),
        result = connection::request(&app, &mut partner, &turn, clip.as_deref(), progress) => result,
    };
    let mut studio = studio::lock(&state)?;
    let session = Session::current(&mut studio, id)?;
    if result.is_ok() && !session.preview {
        session.cancel = None;
        session.partner = Some(partner);
    } else {
        studio.conversation = None;
    }
    result
}

#[tauri::command]
pub fn end_conversation(state: State<'_, SharedStudio>, id: u32) -> Result<(), &'static str> {
    let mut studio = studio::lock(&state)?;
    if Session::current(&mut studio, id).is_ok() {
        studio.conversation = None;
    }
    Ok(())
}
