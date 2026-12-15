use super::{FORMAT, Meter, NO_DEVICE, devices::input_error, drain};
use crate::audio::{Clip, RATE, resample};
use cpal::traits::{DeviceTrait, HostTrait, StreamTrait};
use cpal::{FromSample, SampleFormat, SizedSample};
use rtrb::{Consumer, RingBuffer};
use std::{
    sync::{Arc, atomic::Ordering},
    thread::{self, JoinHandle},
};

enum Source {
    Microphone(cpal::Stream),
    #[cfg(any(feature = "smoke", test))]
    Synthetic,
}

struct Part {
    worker: JoinHandle<Vec<f32>>,
    meter: Arc<Meter>,
    rate: usize,
}

pub struct Recording {
    earlier: Vec<Part>,
    pub device_name: String,
    source: Option<Source>,
    worker: JoinHandle<Vec<f32>>,
    pub meter: Arc<Meter>,
    rate: usize,
}

impl Recording {
    pub fn prepare(
        device_id: Option<String>,
        still_opening: impl FnOnce() -> Result<(), &'static str>,
    ) -> Result<Self, &'static str> {
        #[cfg(feature = "smoke")]
        if matches!(
            device_id.as_deref(),
            None | Some("lisani-fixture" | "lisani-second" | "lisani-missing")
        ) {
            let mut test = Self::synthetic(&crate::smoke::sample()?.samples)?;
            match device_id.as_deref() {
                None | Some("lisani-fixture") => (),
                Some("lisani-second") => test.device_name = "Second synthetic input".into(),
                _ => return Err(NO_DEVICE),
            }
            return Ok(test);
        }
        #[cfg(target_os = "macos")]
        super::permission::authorize()?;
        still_opening()?;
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

    #[cfg(any(feature = "smoke", test))]
    pub(crate) fn synthetic(samples: &[f32]) -> Result<Self, &'static str> {
        let (mut frames, receiver) = RingBuffer::new(samples.len());
        let meter = Arc::new(Meter::default());
        meter.feed(&mut frames, samples, 1);
        drop(frames);
        Self::listen(
            Source::Synthetic,
            "Synthetic input".into(),
            meter,
            receiver,
            crate::audio::RATE,
        )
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
        let device_name = device
            .description()
            .map(|d| d.name().to_owned())
            .unwrap_or_default();
        Self::listen(
            Source::Microphone(stream),
            device_name,
            meter,
            receiver,
            rate,
        )
    }

    fn listen(
        source: Source,
        device_name: String,
        meter: Arc<Meter>,
        receiver: Consumer<f32>,
        rate: usize,
    ) -> Result<Self, &'static str> {
        let worker_meter = meter.clone();
        let worker = thread::Builder::new()
            .name("capture".into())
            .spawn(move || drain(receiver, &worker_meter, rate))
            .map_err(|_| NO_DEVICE)?;
        Ok(Self {
            earlier: Vec::new(),
            device_name,
            source: Some(source),
            worker,
            meter,
            rate,
        })
    }

    pub fn start(&self) -> Result<Arc<Meter>, &'static str> {
        match self.source.as_ref().ok_or("Recording has ended.")? {
            Source::Microphone(stream) => stream.play().map_err(input_error)?,
            #[cfg(any(feature = "smoke", test))]
            Source::Synthetic => {}
        }
        Ok(self.meter.clone())
    }

    pub(crate) fn stop_input(&mut self) {
        self.meter.probing.store(true, Ordering::Release);
        self.meter.cancel_preview();
        self.source = None;
    }

    pub fn can_switch(&self) -> bool {
        // Bound the number of retained capture workers, even for a misbehaving client.
        self.earlier.len() < 8
    }

    pub fn probe(&self) -> Result<Arc<Meter>, &'static str> {
        self.meter.probing.store(true, Ordering::Release);
        self.start()
    }

    pub fn replace_input(&mut self, mut next: Self) -> Result<(), &'static str> {
        next.meter.check_input()?;
        self.meter.check_input()?;
        self.meter.probing.store(true, Ordering::Release);
        next.meter.probing.store(false, Ordering::Release);
        self.stop_input();
        next.earlier = std::mem::take(&mut self.earlier);
        let prior = std::mem::replace(self, next);
        self.earlier.push(Part {
            worker: prior.worker,
            meter: prior.meter,
            rate: prior.rate,
        });
        Ok(())
    }

    pub fn finish(mut self) -> Result<Clip, &'static str> {
        self.stop_input();
        self.earlier.push(Part {
            worker: self.worker,
            meter: self.meter,
            rate: self.rate,
        });
        let mut samples = Vec::new();
        let mut interrupted = false;
        for part in self.earlier {
            let raw = part
                .worker
                .join()
                .map_err(|_| "Recording interrupted. Please try again.")?;
            interrupted |= part.meter.interrupted.load(Ordering::Acquire);
            if raw.is_empty() {
                continue;
            }
            let mut audio = if part.rate == RATE {
                raw
            } else {
                resample(&raw, part.rate, RATE)?
            };
            if samples.is_empty() {
                samples = audio;
            } else {
                samples
                    .try_reserve(audio.len())
                    .map_err(|_| "This recording is too long.")?;
                samples.append(&mut audio);
            }
        }
        // Check minimum duration once for the complete take, not each side of a switch.
        Clip::from_input(samples, RATE, interrupted)
    }
}
