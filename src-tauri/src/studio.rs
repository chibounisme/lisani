use crate::audio::{Clip, RATE, Take};
use crate::capture::{self, Recording};
use rodio::{DeviceSinkBuilder, MixerDeviceSink, Player, buffer::SamplesBuffer};
use std::{
    collections::HashMap,
    num::NonZero,
    sync::{Arc, Mutex, MutexGuard, atomic::Ordering},
};
use tauri::State;

const BUSY: &str = "Finish your current recording first.";
const GONE: &str = "This take is no longer available.";
const OUTPUT_ERROR: &str = "Can’t play audio. Check your output device.";

struct Playback {
    player: Player,
    _sink: MixerDeviceSink,
    start_ms: usize,
}

#[derive(Default)]
pub struct Studio {
    pub in_practice: bool,
    next_id: u32,
    generation: u64,
    pending: bool,
    recording: Option<Recording>,
    clips: HashMap<u32, Arc<Clip>>,
    playback: Option<Playback>,
}

impl Studio {
    pub fn idle(&self) -> bool {
        !self.in_practice
            && !self.pending
            && self.recording.is_none()
            && self.clips.is_empty()
            && self.playback.is_none()
    }

    pub fn clip(&self, id: u32) -> Result<Arc<Clip>, &'static str> {
        self.clips.get(&id).cloned().ok_or(GONE)
    }

    pub fn insert(&mut self, clip: Clip) -> Result<Take, &'static str> {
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

    pub fn clear(&mut self) {
        self.in_practice = false;
        self.generation += 1;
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
pub async fn microphones() -> Result<Vec<capture::Input>, &'static str> {
    capture::inputs()
}

#[tauri::command]
pub async fn start_recording(
    state: State<'_, SharedStudio>,
    device_id: Option<String>,
) -> Result<(), &'static str> {
    let generation = {
        let mut studio = lock(&state)?;
        if studio.recording.is_some() || studio.pending {
            return Err(BUSY);
        }
        studio.playback = None;
        studio.pending = true;
        studio.generation
    };
    let opened = tauri::async_runtime::spawn_blocking(move || Recording::start(device_id)).await;
    let mut studio = lock(&state)?;
    if studio.generation != generation {
        return Err(GONE);
    }
    studio.pending = false;
    studio.recording = Some(opened.map_err(|_| "Could not start recording.")??);
    Ok(())
}

#[tauri::command]
pub fn meter(state: State<'_, SharedStudio>) -> Result<capture::Status, &'static str> {
    Ok(lock(&state)?
        .recording
        .as_ref()
        .ok_or("Microphone is off.")?
        .status())
}

#[tauri::command]
pub async fn finish_recording(state: State<'_, SharedStudio>) -> Result<Take, &'static str> {
    let (recording, generation) = {
        let mut studio = lock(&state)?;
        let recording = studio
            .recording
            .take()
            .ok_or("There’s no active recording.")?;
        studio.pending = true;
        (recording, studio.generation)
    };
    let finished = tauri::async_runtime::spawn_blocking(move || recording.finish()).await;
    let mut studio = lock(&state)?;
    if generation != studio.generation {
        return Err(GONE);
    }
    studio.pending = false;
    studio.insert(finished.map_err(|_| "Can’t finish recording.")??)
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
    lock(&state)?.in_practice = true;
    Ok(())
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

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_discarded_take_cannot_be_replayed_or_finish_analysis_on_a_new_answer() {
        let mut studio = Studio::default();
        let old = studio
            .insert(Clip::from_input(vec![0.25; RATE], RATE, false).unwrap())
            .unwrap();
        let in_flight = studio.clip(old.id).unwrap();
        studio.clear();
        let new = studio
            .insert(Clip::from_input(vec![0.12; RATE], RATE, false).unwrap())
            .unwrap();
        assert!(in_flight.cancelled.load(Ordering::Acquire));
        assert!(studio.clip(old.id).is_err());
        assert_eq!(studio.clip(new.id).unwrap().duration_ms(), 1000);
    }
}
