use super::{NO_DEVICE, Ordering, Recording};
use crate::{camera::Media, capture::Status};

impl Recording {
    pub(crate) fn live_status(&mut self, id: u32, camera: bool) -> Result<Status, &'static str> {
        if self.source.is_none()
            || self.meter.probing.load(Ordering::Acquire)
            || self.camera.is_some() != camera
        {
            return Err("This recording has ended.");
        }
        self.meter.check_input()?;
        // Snapshot the meter and drain its matching audio under one short lock.
        // Conversion and copying the latest JPEG happen after releasing the worker.
        let (mut status, audio) = {
            let mut recent = self.meter.recent.lock().map_err(|_| NO_DEVICE)?;
            (self.meter.read(&recent, id), recent.take_live()?)
        };
        let elapsed = status.analyzed_ms.ok_or(NO_DEVICE)?;
        if elapsed > 120_000 {
            return Err("This recording has ended.");
        }
        let frames = if let Some(camera) = &mut self.camera {
            camera.latest(self.meter.origin_ms.load(Ordering::Acquire), elapsed)?
        } else {
            Vec::new()
        };
        status.live = Some(Media::encode(audio.into_iter().flatten(), frames));
        self.meter.check_input()?;
        Ok(status)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::audio::RATE;

    #[test]
    fn live_overflow_interrupts_the_take_instead_of_returning_partial_audio() {
        let samples = vec![0.25; RATE];
        let mut recording = Recording::fixture(&samples, true).unwrap();
        let deadline = std::time::Instant::now() + std::time::Duration::from_secs(2);
        loop {
            let status = recording.meter.status(1).unwrap();
            if status.interrupted || status.analyzed_ms == Some(1000) {
                break;
            }
            assert!(std::time::Instant::now() < deadline);
            std::thread::sleep(std::time::Duration::from_millis(1));
        }
        assert!(recording.live_status(1, false).is_err());
        assert!(recording.live_status(1, false).is_err());
        assert!(recording.finish().unwrap().interrupted);
        let manual = Recording::synthetic(&samples).unwrap().finish().unwrap();
        assert!(!manual.interrupted);
        assert_eq!(manual.samples, samples);
    }

    #[test]
    fn a_non_streaming_interrupted_or_stopped_input_refuses_live_reads() {
        let mut manual = Recording::synthetic(&vec![0.2; RATE]).unwrap();
        assert!(manual.live_status(1, false).is_err());
        let mut recording = Recording::fixture(&vec![0.2; RATE], true).unwrap();
        recording.meter.interrupted.store(true, Ordering::Release);
        assert!(recording.live_status(1, false).is_err());
        recording.meter.interrupted.store(false, Ordering::Release);
        recording.stop_input();
        assert!(recording.live_status(1, false).is_err());
    }
}
