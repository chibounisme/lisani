mod live;

use super::{FORMAT, Meter, NO_DEVICE, devices::input_error, drain};
use crate::audio::Clip;
use cpal::traits::{DeviceTrait, StreamTrait};
use cpal::{FromSample, SampleFormat, SizedSample};
use rtrb::{Consumer, RingBuffer};
use std::{
    sync::{Arc, atomic::Ordering},
    thread::{self, JoinHandle},
};

enum Source {
    Microphone(cpal::Stream),
    #[cfg(any(feature = "smoke", test))]
    Synthetic(rtrb::Producer<f32>, std::time::Instant),
}

pub struct Recording {
    pub device_name: String,
    source: Option<Source>,
    worker: JoinHandle<Vec<f32>>,
    pub meter: Arc<Meter>,
    rate: usize,
}

impl Recording {
    pub fn prepare(
        device_id: Option<String>,
        live: bool,
        still_opening: impl FnOnce() -> Result<(), &'static str>,
    ) -> Result<Self, &'static str> {
        #[cfg(feature = "smoke")]
        if matches!(
            device_id.as_deref(),
            None | Some("lisani-fixture" | "lisani-second" | "lisani-missing")
        ) {
            let sample = crate::smoke::sample(live)?;
            let mut test = Self::fixture(&sample.samples, live)?;
            match device_id.as_deref() {
                None | Some("lisani-fixture") => (),
                Some("lisani-second") => test.device_name = "Second synthetic input".into(),
                _ => return Err(NO_DEVICE),
            }
            return Ok(test);
        }
        if cfg!(any(test, feature = "smoke")) {
            return Err(NO_DEVICE);
        }
        #[cfg(target_os = "macos")]
        super::permission::authorize()?;
        still_opening()?;
        let (device, config) = super::devices::input(device_id.as_deref())?;
        match config.sample_format() {
            SampleFormat::F32 => Self::open::<f32>(device, config.into(), live),
            SampleFormat::I16 => Self::open::<i16>(device, config.into(), live),
            SampleFormat::I32 => Self::open::<i32>(device, config.into(), live),
            _ => Err(FORMAT),
        }
    }

    #[cfg(test)]
    pub(crate) fn synthetic(samples: &[f32]) -> Result<Self, &'static str> {
        Self::fixture(samples, false)
    }

    #[cfg(any(feature = "smoke", test))]
    pub(crate) fn fixture(samples: &[f32], live: bool) -> Result<Self, &'static str> {
        let (mut frames, receiver) = RingBuffer::new(samples.len());
        let meter = Arc::new(Meter::new(live));
        meter.feed(&mut frames, samples, 1);
        Self::listen(
            Source::Synthetic(frames, std::time::Instant::now()),
            "Synthetic input".into(),
            meter,
            receiver,
            crate::audio::RATE,
        )
    }

    fn open<T: SizedSample>(
        device: cpal::Device,
        config: cpal::StreamConfig,
        live: bool,
    ) -> Result<Self, &'static str>
    where
        f32: FromSample<T>,
    {
        let rate = config.sample_rate as usize;
        let channels = config.channels as usize;
        let (mut frames, receiver) = RingBuffer::new(rate * 2);
        let meter = Arc::new(Meter::new(live));
        let signal = meter.clone();
        let errors = meter.clone();
        let stream = device
            .build_input_stream(
                config,
                move |data: &[T], info| {
                    // Core Audio timestamps the first captured sample on the host clock.
                    if !data.is_empty() && !signal.started.load(Ordering::Relaxed) {
                        let time = info.timestamp();
                        let delay = time.callback.duration_since(time.capture);
                        let now = std::time::Instant::now();
                        let _ = signal
                            .first_sample
                            .set(now.checked_sub(delay).unwrap_or(now));
                        let ms = time.capture.as_nanos() / 1_000_000;
                        signal.origin_ms.store(ms as u64, Ordering::Release);
                    }
                    signal.feed(&mut frames, data, channels);
                },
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
            device_name,
            source: Some(source),
            worker,
            meter,
            rate,
        })
    }

    pub fn start(&self) -> Result<Arc<Meter>, &'static str> {
        match self.source.as_ref().ok_or("error.recordingDone")? {
            Source::Microphone(stream) => stream.play().map_err(input_error)?,
            #[cfg(any(feature = "smoke", test))]
            Source::Synthetic(..) => {}
        }
        Ok(self.meter.clone())
    }

    pub(crate) fn stop_input(&mut self) {
        self.source = None;
    }

    pub fn finish(mut self) -> Result<Clip, &'static str> {
        self.stop_input();
        let raw = self
            .worker
            .join()
            .map_err(|_| "error.recordingInterrupted")?;
        Clip::from_input(
            raw,
            self.rate,
            self.meter.interrupted.load(Ordering::Acquire),
        )
    }
}
