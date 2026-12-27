use super::{BUSY, SharedStudio, lock};
use crate::audio::RATE;
#[cfg(any(test, feature = "smoke"))]
use rodio::queue::SourcesQueueOutput as Output;
#[cfg(not(any(test, feature = "smoke")))]
use rodio::{DeviceSinkBuilder, MixerDeviceSink as Output};
use rodio::{Player, buffer::SamplesBuffer};
use std::{
    num::NonZero,
    sync::{
        Arc,
        atomic::{AtomicBool, Ordering},
    },
    time::{Duration, Instant},
};
use tauri::State;

pub(crate) const OUTPUT_ERROR: &str = "error.output";

pub(super) struct Playback {
    pub(super) clip_id: u32,
    owner: String,
    output: Speaker,
    start_ms: usize,
    progress: Progress,
}

#[cfg(test)]
impl Playback {
    pub(super) fn read(&mut self, count: usize) -> Vec<f32> {
        self.output._sink.by_ref().take(count).collect()
    }
}

pub(crate) struct Speaker {
    pub player: Player,
    interrupted: Arc<AtomicBool>,
    _sink: Output,
}

impl Speaker {
    #[cfg(any(test, feature = "smoke"))]
    pub fn open() -> Result<Self, &'static str> {
        let (player, queue) = Player::new();
        Ok(Self {
            player,
            interrupted: Arc::new(AtomicBool::new(false)),
            _sink: queue,
        })
    }

    #[cfg(not(any(test, feature = "smoke")))]
    pub fn open() -> Result<Self, &'static str> {
        let interrupted = Arc::new(AtomicBool::new(false));
        let signal = interrupted.clone();
        // Try other formats on this device. open_default_sink can switch to another speaker.
        let mut sink = DeviceSinkBuilder::from_default_device()
            .map_err(|_| OUTPUT_ERROR)?
            .with_error_callback(move |error| {
                // ALSA can fail to read the output delay while the stream keeps advancing.
                #[cfg(target_os = "linux")]
                if error.kind() == cpal::ErrorKind::BackendError {
                    return;
                }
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
        Ok(Self {
            player,
            interrupted,
            _sink: sink,
        })
    }

    pub fn interrupted(&self) -> bool {
        self.interrupted.load(Ordering::Acquire)
    }
}

struct Progress {
    elapsed_ms: usize,
    changed: Instant,
}

impl Progress {
    fn stalled(&mut self, elapsed_ms: usize, now: Instant) -> bool {
        if self.elapsed_ms != elapsed_ms {
            self.elapsed_ms = elapsed_ms;
            self.changed = now;
        }
        now.duration_since(self.changed) >= Duration::from_secs(3)
    }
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
        return Err("error.player");
    }
    let mut studio = lock(&state)?;
    if studio.capturing() || studio.partner_speaking() {
        return Err(BUSY);
    }
    let clip = studio.clip(id)?;
    let samples = clip.slice(start_ms, end_ms)?;
    studio.playback = None;
    let output = Speaker::open()?;
    output.player.append(SamplesBuffer::new(
        NonZero::new(1).unwrap(),
        NonZero::new(RATE as u32).unwrap(),
        samples.to_vec(),
    ));
    studio.playback = Some(Playback {
        clip_id: id,
        owner,
        output,
        start_ms,
        progress: Progress {
            elapsed_ms: 0,
            changed: Instant::now(),
        },
    });
    Ok(())
}

#[tauri::command]
pub fn position(
    state: State<'_, SharedStudio>,
    owner: String,
) -> Result<Option<usize>, &'static str> {
    let mut studio = lock(&state)?;
    let Some(playing) = studio.playback.as_mut().filter(|p| p.owner == owner) else {
        return Ok(None);
    };
    if playing.output.interrupted() {
        studio.playback = None;
        return Err(OUTPUT_ERROR);
    }
    if playing.output.player.empty() {
        studio.playback = None;
        return Ok(None);
    }
    let elapsed = playing.output.player.get_pos().as_millis() as usize;
    if playing.progress.stalled(elapsed, Instant::now()) {
        studio.playback = None;
        return Err(OUTPUT_ERROR);
    }
    Ok(Some(playing.start_ms + elapsed))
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

#[test]
fn a_stopped_playhead_is_different_from_slow_polling() {
    let start = Instant::now();
    let mut progress = Progress {
        elapsed_ms: 0,
        changed: start,
    };
    let seconds = |s| start + Duration::from_secs(s);
    assert!(!progress.stalled(0, seconds(1)));
    assert!(!progress.stalled(200, seconds(4)));
    assert!(!progress.stalled(200, seconds(6)));
    assert!(progress.stalled(200, seconds(7)));
}
