mod connection;
mod feedback;
mod input;
mod output;
pub mod pages;
mod realtime;
mod setup;
#[cfg(test)]
mod tests;
mod text;
mod usage;

use crate::{
    audio::Clip,
    openai,
    studio::{self, SharedStudio, Studio},
};
use connection::Connection;
pub(crate) use feedback::Rating;
use input::Input;
pub(crate) use output::Tokens;
use output::{Event, Output, Reply, pcm};
use serde::Deserialize;
use setup::{Route, Scene, Setup};
use std::time::Duration;
use tauri::{AppHandle, State, ipc::Channel};
use tokio::sync::oneshot;

const OPENING: &str = "Ask me one short question to start the conversation. Speak as the listener. Skip introductions and leave my answer to me.";
const CLOSED: &str = "This conversation has ended.";
const BUSY: &str = "Finish the current turn first.";
const TIMEOUT: &str = "The partner took too long. Start a new conversation to try again.";

#[derive(Clone, Copy, Deserialize)]
#[serde(tag = "kind", rename_all = "camelCase", deny_unknown_fields)]
pub enum Turn {
    Opening {},
    Audio { id: u32 },
    Feedback {},
}

struct Partner {
    setup: Setup,
    route: Route,
    instructions: String,
    scene: Option<Scene>,
    answers: u32,
    connection: Option<Connection>,
}

pub struct Session {
    id: u32,
    usage_id: Option<i64>,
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
            usage_id: None,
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

    fn take<'a>(
        &mut self,
        turn: Turn,
        clip: Option<&'a Clip>,
    ) -> Result<(Partner, oneshot::Receiver<()>, Input<'a>), &'static str> {
        let partner = self.partner.as_ref().ok_or(BUSY)?;
        let input = match turn {
            Turn::Opening {} if partner.connection.is_none() => Input::Opening,
            _ if partner.connection.is_none() || self.preview => return Err(CLOSED),
            Turn::Audio { id } if Some(id) == self.recording => {
                Input::recorded(partner.route, clip.ok_or(CLOSED)?)?
            }
            Turn::Feedback {} if partner.answers > 0 => Input::Feedback {
                prompt: feedback::prompt(&partner.setup.language, partner.answers),
                scene: serde_json::json!(partner.scene.as_ref().ok_or(CLOSED)?),
                answers: partner.answers,
            },
            _ => return Err("Choose a new recording from this conversation."),
        };
        self.recording = None;
        let (cancel, end) = oneshot::channel();
        self.cancel = Some(cancel);
        Ok((self.partner.take().ok_or(BUSY)?, end, input))
    }

    fn complete(
        studio: &mut Studio,
        id: u32,
        turn: Turn,
        mut partner: Partner,
        result: Result<Reply, &'static str>,
    ) -> Result<Reply, &'static str> {
        let session = Self::current(studio, id)?;
        if result.is_ok() && !session.preview && !matches!(turn, Turn::Feedback {}) {
            if matches!(turn, Turn::Audio { .. }) {
                partner.answers += 1;
            }
            session.cancel = None;
            session.partner = Some(partner);
        } else {
            studio.conversation = None;
        }
        result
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
    openai::check_conversation_key(&app, setup.revision)?;
    let instructions = setup.instructions(scene.as_ref())?;
    let preview = scene.is_none();
    let partner = Partner {
        setup,
        route,
        instructions,
        scene,
        answers: 0,
        connection: None,
    };
    let mut studio = studio::lock(&state)?;
    Session::begin(&mut studio, partner, preview)
}

#[tauri::command]
pub async fn conversation_reply(
    app: AppHandle,
    state: State<'_, SharedStudio>,
    id: u32,
    turn: Turn,
    progress: Channel<Event>,
) -> Result<Reply, &'static str> {
    let clip;
    let (mut partner, end, input) = {
        let mut studio = studio::lock(&state)?;
        if studio.capturing() {
            return Err(BUSY);
        }
        clip = match turn {
            Turn::Opening {} | Turn::Feedback {} => None,
            Turn::Audio { id } => Some(studio.clip(id)?),
        };
        Session::current(&mut studio, id)?.take(turn, clip.as_deref())?
    };
    let result = tokio::select! {
        biased;
        _ = end => Err(CLOSED),
        _ = tokio::time::sleep(Duration::from_secs(150)) => Err(TIMEOUT),
        result = connection::request(&app, &mut partner, input, clip.as_deref(), progress) => result,
    };
    usage::record(&app, id, turn, &partner, clip.as_deref(), &result).await?;
    // A completed response can be billable even if its assessment fails validation.
    let result = match turn {
        Turn::Feedback {} => result.and_then(|reply| feedback::check(reply, &partner)),
        _ => result,
    };
    let mut studio = studio::lock(&state)?;
    Session::complete(&mut studio, id, turn, partner, result)
}

#[tauri::command]
pub fn end_conversation(state: State<'_, SharedStudio>, id: u32) -> Result<(), &'static str> {
    let mut studio = studio::lock(&state)?;
    if Session::current(&mut studio, id).is_ok() {
        if studio.capturing() {
            return Err(BUSY);
        }
        studio.conversation = None;
    }
    Ok(())
}
