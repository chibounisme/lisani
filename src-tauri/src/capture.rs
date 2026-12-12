use crate::audio::Clip;
use cpal::traits::{DeviceTrait, HostTrait, StreamTrait};
use cpal::{FromSample, SampleFormat, SizedSample};
use rtrb::{Consumer, Producer, RingBuffer};
use serde::Serialize;
use std::{
    sync::{
        Arc,
        atomic::{AtomicBool, AtomicU32, Ordering},
    },
    thread::{self, JoinHandle},
    time::{Duration, Instant},
};

const NO_DEVICE: &str = "Microphone unavailable. Reconnect it or choose another input.";
const FORMAT: &str = "This microphone format isn’t supported. Choose another input.";

fn input_error(error: cpal::Error) -> &'static str {
    use cpal::ErrorKind;
    match error.kind() {
        ErrorKind::DeviceBusy => {
            "The microphone is busy. Close the other app using it or choose another input."
        }
        ErrorKind::UnsupportedConfig => FORMAT,
        #[cfg(target_os = "macos")]
        ErrorKind::PermissionDenied => permission::DENIED,
        #[cfg(target_os = "linux")]
        ErrorKind::PermissionDenied => {
            "Microphone access was denied. Check your sound settings or use another input."
        }
        #[cfg(windows)]
        ErrorKind::PermissionDenied | ErrorKind::BackendError => {
            "Check your input and allow desktop apps in Settings → Privacy & security → Microphone."
        }
        _ => NO_DEVICE,
    }
}

#[derive(Serialize)]
pub struct Input {
    id: String,
    name: String,
}

pub fn inputs() -> Result<Vec<Input>, &'static str> {
    Ok(cpal::default_host()
        .input_devices()
        .map_err(input_error)?
        .filter_map(|device| {
            Some(Input {
                id: device.id().ok()?.to_string(),
                name: device.description().ok()?.name().to_owned(),
            })
        })
        .collect())
}

#[cfg(target_os = "macos")]
mod permission;

#[derive(Default)]
pub struct Meter {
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
    pub fn wait_for_audio(&self) -> Result<(), &'static str> {
        let opened = Instant::now();
        while !self.started.load(Ordering::Acquire) {
            if opened.elapsed() > Duration::from_secs(2) || self.status().interrupted {
                return Err(NO_DEVICE);
            }
            thread::sleep(Duration::from_millis(5));
        }
        Ok(())
    }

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
    pub fn prepare(device_id: Option<String>) -> Result<Self, &'static str> {
        #[cfg(target_os = "macos")]
        permission::authorize()?;
        let host = cpal::default_host();
        let device = match device_id {
            None => host.default_input_device(),
            Some(id) => host.device_by_id(&id.parse().map_err(|_| NO_DEVICE)?),
        }
        .ok_or(NO_DEVICE)?;
        let config = device.default_input_config().map_err(input_error)?;
        match config.sample_format() {
            SampleFormat::F32 => Self::open::<f32>(device, config.into()),
            SampleFormat::I16 => Self::open::<i16>(device, config.into()),
            SampleFormat::I32 => Self::open::<i32>(device, config.into()),
            _ => Err(FORMAT),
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
            .map_err(input_error)?;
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

    pub fn start(&self) -> Result<Arc<Meter>, &'static str> {
        self.stream.play().map_err(input_error)?;
        Ok(self.meter.clone())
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
mod tests;
