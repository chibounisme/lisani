mod connection;
pub mod feedback;
pub mod pages;
mod scene;
mod setup;
#[cfg(test)]
mod tests;
mod usage;

use crate::{
    openai,
    studio::{self, SharedStudio, Studio},
};
pub(crate) use feedback::{Assessment, Rating};
pub(crate) use scene::Scene;
use setup::Setup;
use std::time::Instant;
use tauri::{AppHandle, State};
use tokio::sync::oneshot;

pub(crate) const MODEL: &str = "gpt-live-1.2";
const CLOSED: &str = "This conversation has ended.";
const BUSY: &str = "Finish the current turn first.";

struct Config {
    instructions: String,
    voice: String,
    revision: u32,
}

enum Phase {
    Ready(Config),
    // Dropping this sender cancels the in-flight POST on stop, reload or window close.
    Connecting {
        _cancel: oneshot::Sender<()>,
    },
    Active {
        started: Instant,
        camera: bool,
        usage_id: Option<i64>,
    },
}

pub struct Session {
    id: u32,
    preview: bool,
    language: String,
    answers: u32,
    pub(crate) recording: Option<u32>,
    phase: Phase,
}

impl Session {
    #[cfg(test)]
    pub(crate) fn test_active(camera: bool) -> Box<Self> {
        Box::new(Self {
            id: 1,
            preview: false,
            recording: None,
            answers: 0,
            language: "English".into(),
            phase: Phase::Active {
                started: Instant::now(),
                camera,
                usage_id: None,
            },
        })
    }

    pub(crate) fn consume(&mut self, id: u32) -> Result<(), &'static str> {
        if !self.can_record() || self.recording != Some(id) {
            return Err(CLOSED);
        }
        self.recording = None;
        self.answers += 1;
        Ok(())
    }

    pub fn busy(&self) -> bool {
        matches!(self.phase, Phase::Connecting { .. })
    }

    pub fn can_record(&self) -> bool {
        !self.preview && matches!(self.phase, Phase::Active { .. })
    }

    pub(crate) fn camera(&self) -> bool {
        matches!(self.phase, Phase::Active { camera: true, .. })
    }

    fn begin(
        studio: &mut Studio,
        config: Config,
        language: String,
        preview: bool,
    ) -> Result<u32, &'static str> {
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
            preview,
            language,
            answers: 0,
            recording: None,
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

    fn connect(&mut self, camera: bool) -> Result<(Config, oneshot::Receiver<()>), &'static str> {
        if !matches!(self.phase, Phase::Ready(_)) || (camera && self.preview) {
            return Err(BUSY);
        }
        let (cancel, end) = oneshot::channel();
        let next = Phase::Connecting { _cancel: cancel };
        let Phase::Ready(config) = std::mem::replace(&mut self.phase, next) else {
            unreachable!()
        };
        Ok((config, end))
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
    scene: Option<Scene>,
    confirmed: bool,
) -> Result<u32, &'static str> {
    if !confirmed {
        return Err("Confirm your conversation partner first.");
    }
    let config = Config {
        instructions: setup.instructions(scene.as_ref())?,
        voice: setup.voice,
        revision: setup.revision,
    };
    openai::check_conversation_key(&app, config.revision)?;
    let mut studio = studio::lock(&state)?;
    Session::begin(&mut studio, config, setup.language, scene.is_none())
}

#[tauri::command]
pub async fn live_offer(
    app: AppHandle,
    state: State<'_, SharedStudio>,
    id: u32,
    sdp: String,
    camera: bool,
) -> Result<String, &'static str> {
    connection::validate_sdp(&sdp, camera)?;
    let (config, end) = {
        let mut studio = studio::lock(&state)?;
        Session::current(&mut studio, id)?.connect(camera)?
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
    match response.and_then(|sdp| {
        openai::check_conversation_key(&app, config.revision)?;
        Ok(sdp)
    }) {
        Ok(sdp) => {
            session.phase = Phase::Active {
                started,
                camera,
                usage_id,
            };
            Ok(sdp)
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
    answers: Option<u32>,
    recorded_ms: Option<u32>,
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
            answers.unwrap_or_default(),
            recorded_ms.unwrap_or_default(),
        )
        .await;
    }
    Ok(())
}
