mod connection;
mod feedback;
pub mod pages;
mod scene;
mod setup;
#[cfg(test)]
mod tests;
mod usage;

use crate::{
    camera::Choice,
    openai,
    studio::{self, SharedStudio, Studio},
};
pub(crate) use feedback::{Assessment, Rating};
pub(crate) use scene::Scene;
use setup::{Config, Setup};
use std::time::Instant;
use tauri::{AppHandle, State};
use tokio::sync::oneshot;

pub(crate) const MODEL: &str = "gpt-live-1.2";
const CLOSED: &str = "This conversation has ended.";
const BUSY: &str = "A call is already in progress.";

enum Phase {
    Ready(Config),
    Connecting {
        _cancel: oneshot::Sender<()>,
    },
    Active {
        started: Instant,
        usage_id: Option<i64>,
    },
}

pub struct Session {
    pub(crate) id: u32,
    pub(crate) video_submitted: bool,
    camera: Option<Choice>,
    phase: Phase,
}

impl Session {
    pub fn busy(&self) -> bool {
        matches!(self.phase, Phase::Connecting { .. })
    }

    pub fn can_record(&self) -> bool {
        matches!(self.phase, Phase::Active { .. })
    }

    pub(crate) fn stop_video(&mut self) {
        if let Some(choice) = &mut self.camera {
            *choice = Choice::Off(choice.attempt());
        }
    }

    pub(crate) fn camera_choice(studio: &mut Studio, id: u32) -> Option<&mut Choice> {
        if !studio.in_practice || studio.session.check().is_err() {
            return None;
        }
        let session = Self::current(studio, id).ok()?;
        if !session.can_record() {
            return None;
        }
        session.camera.as_mut()
    }

    fn begin(studio: &mut Studio, config: Config) -> Result<u32, &'static str> {
        if studio.installing
            || studio.capturing()
            || studio.conversation.is_some()
            || !studio.in_practice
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
            video_submitted: false,
            camera: None,
            phase: Phase::Ready(config),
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

    fn connect(&mut self) -> Result<(Config, oneshot::Receiver<()>), &'static str> {
        if !matches!(self.phase, Phase::Ready(_)) {
            return Err(BUSY);
        }
        let (cancel, end) = oneshot::channel();
        let next = Phase::Connecting { _cancel: cancel };
        let Phase::Ready(config) = std::mem::replace(&mut self.phase, next) else {
            unreachable!()
        };
        Ok((config, end))
    }

    fn activate(&mut self, started: Instant, usage_id: Option<i64>, video: bool) {
        self.camera = video.then_some(Choice::Off(0));
        self.phase = Phase::Active { started, usage_id };
    }

    fn end(studio: &mut Studio, id: u32) -> Result<Option<Box<Self>>, &'static str> {
        if Self::current(studio, id).is_err() {
            return Ok(None);
        }
        if studio.capturing() {
            return Err(BUSY);
        }
        Ok(studio.conversation.take())
    }
}

#[tauri::command]
pub fn begin_conversation(
    app: AppHandle,
    state: State<'_, SharedStudio>,
    setup: Setup,
    scene: Scene,
    confirmed: bool,
) -> Result<u32, &'static str> {
    if !confirmed {
        return Err("Confirm your conversation partner first.");
    }
    let config = setup.config(&scene)?;
    openai::check_conversation_key(&app, config.revision)?;
    let mut studio = studio::lock(&state)?;
    Session::begin(&mut studio, config)
}

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Offer {
    sdp: String,
    video: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    usage_id: Option<i64>,
}

#[tauri::command]
pub async fn live_offer(
    app: AppHandle,
    state: State<'_, SharedStudio>,
    id: u32,
    sdp: String,
    camera: bool,
) -> Result<Offer, &'static str> {
    connection::validate_sdp(&sdp, camera)?;
    let (config, end) = {
        let mut studio = studio::lock(&state)?;
        Session::current(&mut studio, id)?.connect()?
    };
    let started = Instant::now();
    let response = tokio::select! {
        biased;
        _ = end => return Err(CLOSED),
        result = connection::request(&app, &config, &sdp, camera) => result,
    };
    let usage_id = if response.is_ok() {
        usage::initialize(&app, id).await?
    } else {
        None
    };
    let mut studio = studio::lock(&state)?;
    let session = Session::current(&mut studio, id)?;
    match response.and_then(|answer| {
        openai::check_conversation_key(&app, config.revision)?;
        Ok(answer)
    }) {
        Ok((sdp, video)) => {
            session.activate(started, usage_id, video);
            Ok(Offer {
                sdp,
                video,
                usage_id,
            })
        }
        Err(error) => {
            studio.conversation = None;
            Err(error)
        }
    }
}

#[tauri::command]
pub async fn end_conversation(
    app: AppHandle,
    state: State<'_, SharedStudio>,
    id: u32,
    video_ms: Option<u32>,
    recorded_ms: Option<u32>,
    usage: Option<usage::Report>,
) -> Result<(), &'static str> {
    let session = {
        let mut studio = studio::lock(&state)?;
        Session::end(&mut studio, id)?
    };
    if let Some(session) = session {
        usage::finish(
            app,
            *session,
            video_ms.unwrap_or_default(),
            recorded_ms.unwrap_or_default(),
            usage,
        )
        .await;
    }
    Ok(())
}
