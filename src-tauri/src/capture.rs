use crate::audio::Clip;
use cpal::traits::{DeviceTrait, HostTrait, StreamTrait};
use cpal::{FromSample, SampleFormat, SizedSample};
use rtrb::{Consumer, Producer, RingBuffer};
use serde::Serialize;
use std::{
    sync::{
        Arc,
        atomic::{AtomicBool, AtomicU32, Ordering},
        mpsc,
    },
    thread::{self, JoinHandle},
    time::{Duration, Instant},
};

const NO_DEVICE: &str = "Microphone unavailable. Reconnect it or choose another input.";
const DENIED: &str =
    "Allow Lisani in System Settings → Privacy & Security → Microphone, then try again.";

#[derive(Serialize)]
pub struct Input {
    id: String,
    name: String,
}

pub fn inputs() -> Result<Vec<Input>, &'static str> {
    Ok(cpal::default_host()
        .input_devices()
        .map_err(|_| NO_DEVICE)?
        .filter_map(|device| {
            Some(Input {
                id: device.id().ok()?.to_string(),
                name: device.description().ok()?.name().to_owned(),
            })
        })
        .collect())
}

#[cfg(target_os = "macos")]
fn authorize() -> Result<(), &'static str> {
    use block2::RcBlock;
    use objc2::runtime::Bool;
    use objc2_av_foundation::{AVAuthorizationStatus as Status, AVCaptureDevice, AVMediaTypeAudio};

    // Only AVMediaTypeAudio is passed. AVFoundation copies the completion block.
    unsafe {
        let audio = AVMediaTypeAudio.ok_or(NO_DEVICE)?;
        match AVCaptureDevice::authorizationStatusForMediaType(audio) {
            Status::Authorized => Ok(()),
            Status::NotDetermined => {
                let (tx, rx) = mpsc::channel();
                let callback = RcBlock::new(move |granted: Bool| {
                    let _ = tx.send(granted.as_bool());
                });
                AVCaptureDevice::requestAccessForMediaType_completionHandler(audio, &callback);
                match rx.recv_timeout(Duration::from_secs(120)) {
                    Ok(true) => Ok(()),
                    _ => Err(DENIED),
                }
            }
            _ => Err(DENIED),
        }
    }
}

#[derive(Default)]
struct Meter {
    level: AtomicU32,
    interrupted: AtomicBool,
    started: AtomicBool,
}

#[derive(Serialize)]
pub struct Status {
    level: f32,
    interrupted: bool,
}

impl Meter {
    fn status(&self) -> Status {
        Status {
            level: f32::from_bits(self.level.load(Ordering::Relaxed)),
            interrupted: self.interrupted.load(Ordering::Acquire),
        }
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
        self.level.store(peak.to_bits(), Ordering::Relaxed);
        if !data.is_empty() {
            self.started.store(true, Ordering::Release);
        }
    }
}

fn drain(mut frames: Consumer<f32>, meter: &Meter) -> Vec<f32> {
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
        }
        if abandoned {
            break;
        }
        if last_frame.elapsed() > Duration::from_secs(3) {
            meter.interrupted.store(true, Ordering::Release);
            break;
        }
        thread::sleep(Duration::from_millis(12));
    }
    samples
}

pub struct Recording {
    stream: cpal::Stream,
    worker: JoinHandle<Vec<f32>>,
    meter: Arc<Meter>,
    rate: usize,
}

impl Recording {
    pub fn start(device_id: Option<String>) -> Result<Self, &'static str> {
        #[cfg(target_os = "macos")]
        authorize()?;
        let host = cpal::default_host();
        let device = match device_id {
            None => host.default_input_device(),
            Some(id) => host.device_by_id(&id.parse().map_err(|_| NO_DEVICE)?),
        }
        .ok_or(NO_DEVICE)?;
        let config = device.default_input_config().map_err(|_| NO_DEVICE)?;
        match config.sample_format() {
            SampleFormat::F32 => Self::open::<f32>(device, config.into()),
            SampleFormat::I16 => Self::open::<i16>(device, config.into()),
            SampleFormat::I32 => Self::open::<i32>(device, config.into()),
            _ => Err("This microphone format isn’t supported. Choose another input."),
        }
    }

    fn open<T: SizedSample>(
        device: cpal::Device,
        config: cpal::StreamConfig,
    ) -> Result<Self, &'static str>
    where
        f32: FromSample<T>,
    {
        let rate = config.sample_rate as usize;
        let channels = config.channels as usize;
        if !(8000..=384_000).contains(&rate) || channels == 0 {
            return Err(NO_DEVICE);
        }
        let (mut frames, receiver) = RingBuffer::new(rate * 2);
        let meter = Arc::new(Meter::default());
        let signal = meter.clone();
        let errors = meter.clone();
        let stream = device
            .build_input_stream(
                config,
                move |data: &[T], _| signal.feed(&mut frames, data, channels),
                move |error| {
                    if error.kind() != cpal::ErrorKind::RealtimeDenied {
                        errors.interrupted.store(true, Ordering::Release);
                    }
                },
                None,
            )
            .map_err(|_| NO_DEVICE)?;
        stream.play().map_err(|_| NO_DEVICE)?;
        let opened = Instant::now();
        while !meter.started.load(Ordering::Acquire) {
            if opened.elapsed() > Duration::from_secs(2) || meter.status().interrupted {
                return Err(NO_DEVICE);
            }
            thread::sleep(Duration::from_millis(5));
        }
        let worker_meter = meter.clone();
        let worker = thread::Builder::new()
            .name("capture".into())
            .spawn(move || drain(receiver, &worker_meter))
            .map_err(|_| NO_DEVICE)?;
        Ok(Self {
            stream,
            worker,
            meter,
            rate,
        })
    }

    pub fn status(&self) -> Status {
        self.meter.status()
    }

    pub fn finish(self) -> Result<Clip, &'static str> {
        drop(self.stream);
        let samples = self
            .worker
            .join()
            .map_err(|_| "Recording interrupted. Please try again.")?;
        Clip::from_input(samples, self.rate, self.meter.status().interrupted)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn lost_audio_is_flagged_and_the_remaining_sound_is_preserved() {
        let (mut frames, receiver) = RingBuffer::new(4800);
        let meter = Meter::default();
        for _ in 0..100 {
            meter.feed(&mut frames, &[0.2_f32; 96], 2);
        }
        assert!(!meter.interrupted.load(Ordering::Acquire));
        meter.feed(&mut frames, &[0.2_f32; 80], 2);
        drop(frames);
        let state = meter.status();
        assert!(state.interrupted);
        assert!(state.level > 0.0);
        let saved = drain(receiver, &meter);
        assert_eq!(saved.len(), 4800);
        assert!(saved.iter().all(|s| *s == 0.2));
    }
}
