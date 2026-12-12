pub mod input;
#[cfg(test)]
mod tests;

use crate::audio::{Clip, RATE, Take};
use crate::capture::Recording;
use rodio::{DeviceSinkBuilder, MixerDeviceSink, Player, buffer::SamplesBuffer};
use std::{
    collections::HashMap,
    num::NonZero,
    sync::{
        Arc, Mutex, MutexGuard,
        atomic::{AtomicBool, Ordering},
    },
};
use tauri::State;

const BUSY: &str = "Finish your current recording first.";
const INSTALLING: &str = "An update is being installed.";
const GONE: &str = "This take is no longer available.";
const OUTPUT_ERROR: &str = "Can’t play audio. Check your output device.";

struct Playback {
    player: Player,
    _sink: MixerDeviceSink,
    start_ms: usize,
}

#[derive(Clone, Default)]
pub struct Session(Arc<AtomicBool>);

impl Session {
    pub fn check(&self) -> Result<(), &'static str> {
        if self.0.load(Ordering::Acquire) {
            Err(GONE)
        } else {
            Ok(())
        }
    }
}

#[derive(Default)]
pub struct Studio {
    pub in_practice: bool,
    pub installing: bool,
    next_id: u32,
    pub session: Session,
    pending: bool,
    recording: Option<Recording>,
    clips: HashMap<u32, Arc<Clip>>,
    playback: Option<Playback>,
}

impl Studio {
    pub fn idle(&self) -> bool {
        !self.in_practice
            && !self.installing
            && !self.pending
            && self.recording.is_none()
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
        if self.clips.len() >= 6 {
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
        if self.in_practice || self.pending || self.recording.is_some() {
            return Err(BUSY);
        }
        self.clear();
        self.in_practice = true;
        Ok(())
    }

    fn prepare_capture(&mut self) -> Result<Session, &'static str> {
        if !self.in_practice {
            return Err("Start a practice before recording.");
        }
        if self.pending || self.recording.is_some() {
            return Err(BUSY);
        }
        self.playback = None;
        self.pending = true;
        Ok(self.session.clone())
    }

    pub fn clear(&mut self) {
        self.in_practice = false;
        self.session.0.store(true, Ordering::Release);
        self.session = Session::default();
        self.pending = false;
        self.recording = None;
        self.playback = None;
        for (_, clip) in self.clips.drain() {
            clip.cancelled.store(true, Ordering::Release);
        }
    }

    pub fn play(&mut self, samples: &[f32], start_ms: usize) -> Result<(), &'static str> {
        if self.recording.is_some() || self.pending {
            return Err(BUSY);
        }
        self.playback = None;
        let mut sink = DeviceSinkBuilder::open_default_sink().map_err(|_| OUTPUT_ERROR)?;
        sink.log_on_drop(false);
        let player = Player::connect_new(sink.mixer());
        player.append(SamplesBuffer::new(
            NonZero::new(1).unwrap(),
            NonZero::new(RATE as u32).unwrap(),
            samples.to_vec(),
        ));
        self.playback = Some(Playback {
            player,
            _sink: sink,
            start_ms,
        });
        Ok(())
    }
}

pub type SharedStudio = Mutex<Studio>;

pub fn lock(state: &SharedStudio) -> Result<MutexGuard<'_, Studio>, &'static str> {
    state
        .lock()
        .map_err(|_| "Audio is unavailable. Restart Lisani.")
}

#[tauri::command]
pub async fn play_clip(
    state: State<'_, SharedStudio>,
    id: u32,
    start_ms: usize,
    end_ms: usize,
) -> Result<(), &'static str> {
    let mut studio = lock(&state)?;
    let clip = studio.clip(id)?;
    studio.play(clip.slice(start_ms, end_ms)?, start_ms)
}

#[tauri::command]
pub fn position(state: State<'_, SharedStudio>) -> Result<Option<usize>, &'static str> {
    let mut studio = lock(&state)?;
    if let Some(playing) = &studio.playback
        && !playing.player.empty()
    {
        return Ok(Some(
            playing.start_ms + playing.player.get_pos().as_millis() as usize,
        ));
    }
    studio.playback = None;
    Ok(None)
}

#[tauri::command]
pub async fn stop_playback(state: State<'_, SharedStudio>) -> Result<(), &'static str> {
    lock(&state)?.playback = None;
    Ok(())
}

#[tauri::command]
pub fn discard_clip(state: State<'_, SharedStudio>, id: u32) -> Result<(), &'static str> {
    let mut studio = lock(&state)?;
    studio.playback = None;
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
    if quit {
        app.exit(0);
    }
    Ok(())
}
