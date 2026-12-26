mod devices;
mod echo;
mod monitor;
mod recording;
mod spectrum;
pub use devices::{Input, inputs, verify_input};
pub use echo::Playback;
pub use monitor::Status;
pub use recording::Recording;
pub(crate) use spectrum::BANDS;

use cpal::{FromSample, SizedSample};
use rtrb::{Consumer, Producer};
use std::{
    sync::{
        Mutex,
        atomic::{AtomicBool, AtomicU32, Ordering},
    },
    thread,
    time::{Duration, Instant},
};

const NO_DEVICE: &str = "Microphone unavailable. Reconnect it or choose another input.";
const FORMAT: &str = "This microphone format isn’t supported. Choose another input.";

#[cfg(target_os = "macos")]
pub mod permission;

#[derive(serde::Serialize)]
pub struct Pcm {
    pub(crate) audio: String,
}

impl Pcm {
    pub(crate) fn encode(samples: impl Iterator<Item = f32>) -> Self {
        use base64::{Engine, engine::general_purpose::STANDARD};
        let pcm: Vec<_> = samples
            .flat_map(|s| ((s.clamp(-1.0, 1.0) * i16::MAX as f32).round() as i16).to_le_bytes())
            .collect();
        Self {
            audio: STANDARD.encode(pcm),
        }
    }
}

#[derive(Default)]
pub struct Meter {
    level: AtomicU32,
    interrupted: AtomicBool,
    started: AtomicBool,
    recent: Mutex<monitor::Recent>,
    playback: Mutex<echo::Reference>,
    origin_ms: std::sync::atomic::AtomicU64,
    first_sample: std::sync::OnceLock<Instant>,
    completed_ms: std::sync::atomic::AtomicUsize,
    continuous: bool,
}

impl Meter {
    fn new(live: bool) -> Self {
        Self {
            recent: Mutex::new(monitor::Recent::new(live)),
            continuous: live,
            ..Self::default()
        }
    }

    pub fn wait_for_audio(&self) -> Result<(), &'static str> {
        let opened = Instant::now();
        while !self.started.load(Ordering::Acquire) {
            if opened.elapsed() > Duration::from_secs(2) || self.interrupted.load(Ordering::Acquire)
            {
                return Err(NO_DEVICE);
            }
            thread::sleep(Duration::from_millis(5));
        }
        Ok(())
    }

    pub fn status(&self, recording_id: u32) -> Result<Status, &'static str> {
        let recent = self.recent.lock().map_err(|_| NO_DEVICE)?;
        Ok(self.read(&recent, recording_id))
    }

    fn read(&self, recent: &monitor::Recent, recording_id: u32) -> Status {
        let mut status = recent.status(
            f32::from_bits(self.level.load(Ordering::Relaxed)),
            self.interrupted.load(Ordering::Acquire),
            recording_id,
        );
        status.captured_ms = self
            .first_sample
            .get()
            .map(|start| start.elapsed().as_millis() as u64);
        status
    }

    fn check_input(&self) -> Result<(), &'static str> {
        if self.interrupted.load(Ordering::Acquire) {
            return Err("Recording interrupted. Review the audio that was captured.");
        }
        Ok(())
    }

    fn feed<T: SizedSample>(&self, frames: &mut Producer<f32>, data: &[T], channels: usize)
    where
        f32: FromSample<T>,
    {
        let mut peak = 0.0_f32;
        for frame in data.chunks_exact(channels) {
            let sample = frame.iter().map(|s| s.to_sample::<f32>()).sum::<f32>() / channels as f32;
            if !sample.is_finite() || frames.push(sample.clamp(-1.0, 1.0)).is_err() {
                self.interrupted.store(true, Ordering::Release);
                return;
            }
            peak = peak.max(sample.abs());
        }
        self.level.store(peak.min(1.0).to_bits(), Ordering::Relaxed);
        if !data.is_empty() {
            self.started.store(true, Ordering::Release);
        }
    }
}

fn drain(mut frames: Consumer<f32>, meter: &Meter, rate: usize) -> Vec<f32> {
    let mut monitor = monitor::Monitor::new(rate);
    let mut samples = Vec::new();
    let mut last_frame = Instant::now();
    loop {
        let abandoned = frames.is_abandoned();
        let count = frames.slots();
        if count > 0 {
            // Keep enough headroom for resampling and replay if a device is left running.
            if samples.len() + count > 64 * 1024 * 1024 || samples.try_reserve(count).is_err() {
                meter.interrupted.store(true, Ordering::Release);
                break;
            }
            let chunk = frames
                .read_chunk(count)
                .expect("single consumer owns available frames");
            let (head, tail) = chunk.as_slices();
            samples.extend_from_slice(head);
            samples.extend_from_slice(tail);
            chunk.commit_all();
            last_frame = Instant::now();
            if let Ok(live) = &mut monitor {
                live.release(&mut samples, meter.completed_ms.load(Ordering::Acquire));
                if let Err(error) = live.update(&samples, meter) {
                    monitor = Err(error);
                }
            }
            if monitor.is_err()
                && let Ok(mut recent) = meter.recent.lock()
            {
                recent.failed = true;
            }
        }
        if abandoned {
            if meter.continuous
                && let Ok(monitor) = monitor
            {
                return monitor.flush(&samples, meter).unwrap_or_else(|_| {
                    meter.interrupted.store(true, Ordering::Release);
                    Vec::new()
                });
            }
            break;
        }
        if !samples.is_empty() && last_frame.elapsed() > Duration::from_secs(3) {
            meter.interrupted.store(true, Ordering::Release);
            break;
        }
        thread::sleep(Duration::from_millis(12));
    }
    samples
}

#[cfg(test)]
mod tests;
