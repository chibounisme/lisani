use super::{BUSY, SharedStudio, lock};
use crate::audio::RATE;
use rodio::{DeviceSinkBuilder, MixerDeviceSink, Player, buffer::SamplesBuffer};
use std::{
    num::NonZero,
    sync::{
        Arc,
        atomic::{AtomicBool, Ordering},
    },
};
use tauri::State;

const OUTPUT_ERROR: &str = "Can’t play audio. Check your output device.";

pub(super) struct Playback {
    pub(super) clip_id: u32,
    owner: String,
    player: Player,
    interrupted: Arc<AtomicBool>,
    _sink: MixerDeviceSink,
    start_ms: usize,
}

#[tauri::command]
pub async fn play_clip(
    state: State<'_, SharedStudio>,
    id: u32,
    owner: String,
    start_ms: usize,
    end_ms: usize,
) -> Result<(), &'static str> {
    if owner.is_empty() || owner.len() > 128 {
        return Err("Choose an available player.");
    }
    let mut studio = lock(&state)?;
    if studio.recording.is_some() || studio.pending {
        return Err(BUSY);
    }
    let clip = studio.clip(id)?;
    let samples = clip.slice(start_ms, end_ms)?;
    studio.playback = None;
    let interrupted = Arc::new(AtomicBool::new(false));
    let signal = interrupted.clone();
    // Try other formats on this device. open_default_sink can switch to another speaker.
    let mut sink = DeviceSinkBuilder::from_default_device()
        .map_err(|_| OUTPUT_ERROR)?
        .with_error_callback(move |error| {
            if !matches!(
                error.kind(),
                cpal::ErrorKind::RealtimeDenied | cpal::ErrorKind::Xrun
            ) {
                signal.store(true, Ordering::Release);
            }
        })
        .open_sink_or_fallback()
        .map_err(|_| OUTPUT_ERROR)?;
    sink.log_on_drop(false);
    let player = Player::connect_new(sink.mixer());
    player.append(SamplesBuffer::new(
        NonZero::new(1).unwrap(),
        NonZero::new(RATE as u32).unwrap(),
        samples.to_vec(),
    ));
    studio.playback = Some(Playback {
        clip_id: id,
        owner,
        player,
        interrupted,
        _sink: sink,
        start_ms,
    });
    Ok(())
}

#[tauri::command]
pub fn position(
    state: State<'_, SharedStudio>,
    owner: String,
) -> Result<Option<usize>, &'static str> {
    let mut studio = lock(&state)?;
    let Some(playing) = studio.playback.as_ref().filter(|p| p.owner == owner) else {
        return Ok(None);
    };
    if playing.interrupted.load(Ordering::Acquire) {
        studio.playback = None;
        return Err(OUTPUT_ERROR);
    }
    if playing.player.empty() {
        studio.playback = None;
        return Ok(None);
    }
    Ok(Some(
        playing.start_ms + playing.player.get_pos().as_millis() as usize,
    ))
}

#[tauri::command]
pub async fn stop_playback(
    state: State<'_, SharedStudio>,
    owner: Option<String>,
) -> Result<(), &'static str> {
    let mut studio = lock(&state)?;
    if studio
        .playback
        .as_ref()
        .is_some_and(|p| owner.is_none_or(|id| p.owner == id))
    {
        studio.playback = None;
    }
    Ok(())
}
