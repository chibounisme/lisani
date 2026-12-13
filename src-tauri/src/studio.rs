pub mod dictation_review;
pub mod input;
pub mod playback;
#[cfg(test)]
mod tests;

use crate::audio::{Clip, Take};
use crate::capture::Recording;
use playback::Playback;
use std::{
    collections::HashMap,
    sync::{
        Arc, Mutex, MutexGuard,
        atomic::{AtomicBool, Ordering},
    },
    time::Instant,
};
use tauri::State;

const BUSY: &str = "Finish your current recording first.";
const INSTALLING: &str = "An update is being installed.";
const GONE: &str = "This take is no longer available.";

#[derive(Clone, Default)]
pub struct Session(Arc<AtomicBool>);

impl Session {
    pub fn cancel(&self) {
        self.0.store(true, Ordering::Release);
    }

    pub fn check(&self) -> Result<(), &'static str> {
        if self.0.load(Ordering::Acquire) {
            Err(GONE)
        } else {
            Ok(())
        }
    }
}

#[derive(PartialEq)]
enum Pending {
    Opening,
    Finishing,
}

#[derive(Default)]
pub struct Studio {
    pub in_practice: bool,
    pub installing: bool,
    next_id: u32,
    pub(crate) next_conversation: u32,
    pub(crate) conversation: Option<Box<crate::conversation::Session>>,
    recording_id: u32,
    pub session: Session,
    pub capture_before: Option<Instant>,
    pending: Option<Pending>,
    recording: Option<Recording>,
    clips: HashMap<u32, Arc<Clip>>,
    playback: Option<Playback>,
    reviewable: Option<u32>,
    review: Option<dictation_review::Review>,
}

impl Studio {
    pub(crate) fn partner_speaking(&self) -> bool {
        self.conversation
            .as_ref()
            .is_some_and(|session| session.busy())
    }

    pub fn capturing(&self) -> bool {
        self.pending.is_some() || self.recording.is_some()
    }

    pub fn idle(&self) -> bool {
        !self.in_practice
            && self.conversation.is_none()
            && !self.installing
            && !self.capturing()
            && self.clips.is_empty()
            && self.playback.is_none()
    }

    pub fn clip(&self, id: u32) -> Result<Arc<Clip>, &'static str> {
        self.clips.get(&id).cloned().ok_or(GONE)
    }

    pub fn insert(&mut self, clip: Clip) -> Result<Take, &'static str> {
        if self.installing {
            return Err(INSTALLING);
        }
        // A conversation may have one unsent draft alongside six retained answers.
        if self.clips.len() >= 6 + usize::from(self.conversation.is_some()) {
            return Err("Finish this practice before starting another take.");
        }
        self.next_id = self
            .next_id
            .checked_add(1)
            .ok_or("Restart Lisani to make more recordings.")?;
        let take = clip.summary(self.next_id);
        self.clips.insert(self.next_id, Arc::new(clip));
        Ok(take)
    }

    fn begin(&mut self) -> Result<(), &'static str> {
        if self.installing {
            return Err(INSTALLING);
        }
        if self.in_practice || self.capturing() || self.conversation.is_some() {
            return Err(BUSY);
        }
        self.clear();
        self.in_practice = true;
        Ok(())
    }

    fn check_capture_time(&self) -> Result<(), &'static str> {
        if self
            .capture_before
            .is_some_and(|limit| Instant::now() >= limit)
        {
            return Err("The microphone took too long to open. Start dictation again.");
        }
        Ok(())
    }

    pub(crate) fn prepare_capture(&mut self) -> Result<Session, &'static str> {
        if !self.in_practice {
            return Err("Start a practice before recording.");
        }
        self.session.check()?;
        self.check_capture_time()?;
        if self.capturing() {
            return Err(BUSY);
        }
        if let Some(conversation) = self.conversation.as_mut() {
            if !conversation.can_record() {
                return Err("Wait for the partner to finish or stop the conversation.");
            }
            conversation.recording = None;
        }
        self.recording_id = self
            .recording_id
            .checked_add(1)
            .ok_or("Restart Lisani to make more recordings.")?;
        self.reviewable = None;
        self.playback = None;
        self.pending = Some(Pending::Opening);
        Ok(self.session.clone())
    }

    fn check_opening(&self, id: u32) -> Result<(), &'static str> {
        if self.recording_id != id || self.pending != Some(Pending::Opening) {
            return Err("Recording cancelled.");
        }
        self.session.check()
    }

    pub(crate) fn stop_input(&mut self, session: &Session) -> bool {
        if Arc::ptr_eq(&self.session.0, &session.0)
            && let Some(recording) = self.recording.as_mut()
        {
            recording.stop_input();
            return true;
        }
        false
    }

    fn end_capture(&mut self) -> Option<Recording> {
        let recording = self.recording.take()?;
        recording.meter.cancel_preview();
        Some(recording)
    }

    pub fn clear_cancelled(&mut self) {
        if self.session.check().is_err() {
            self.clear();
        }
    }

    pub fn clear(&mut self) {
        self.clear_review();
        self.conversation = None;
        self.in_practice = false;
        self.session.cancel();
        self.session = Session::default();
        self.capture_before = None;
        self.pending = None;
        self.end_capture();
        self.playback = None;
        for (_, clip) in self.clips.drain() {
            clip.cancelled.store(true, Ordering::Release);
        }
    }
}

pub type SharedStudio = Mutex<Studio>;

pub fn lock(state: &SharedStudio) -> Result<MutexGuard<'_, Studio>, &'static str> {
    state
        .lock()
        .map_err(|_| "Audio is unavailable. Restart Lisani.")
}

#[tauri::command]
pub fn discard_clip(state: State<'_, SharedStudio>, id: u32) -> Result<(), &'static str> {
    let mut studio = lock(&state)?;
    if studio.playback.as_ref().is_some_and(|p| p.clip_id == id) {
        studio.playback = None;
    }
    if let Some(clip) = studio.clips.remove(&id) {
        clip.cancelled.store(true, Ordering::Release);
    }
    Ok(())
}

#[tauri::command]
pub fn begin_session(state: State<'_, SharedStudio>) -> Result<(), &'static str> {
    lock(&state)?.begin()
}

#[tauri::command]
pub fn clear_session(
    app: tauri::AppHandle,
    state: State<'_, SharedStudio>,
    quit: bool,
) -> Result<(), &'static str> {
    lock(&state)?.clear();
    crate::dictation::clear(&app);
    if quit {
        app.exit(0);
    }
    Ok(())
}
