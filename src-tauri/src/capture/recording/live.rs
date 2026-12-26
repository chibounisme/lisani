use super::{NO_DEVICE, Ordering, Recording};
use crate::{
    audio::{Clip, FRAME_MS, RATE},
    camera::{Frame, Media},
    capture::Status,
};

const ENDED: &str = "This recording has ended.";

#[derive(Default)]
pub(super) struct Answer {
    start_ms: usize,
    samples: Vec<f32>,
    frames: Vec<Frame>,
}

impl Answer {
    fn split(&mut self, end_ms: usize, camera: bool) -> Result<Clip, &'static str> {
        let duration = end_ms.checked_sub(self.start_ms).ok_or(ENDED)?;
        if !(200..=120_000).contains(&duration) || !duration.is_multiple_of(FRAME_MS) {
            return Err(ENDED);
        }
        let count = duration * (RATE / 1000);
        if count > self.samples.len() {
            return Err(ENDED);
        }
        let first = self
            .frames
            .partition_point(|f| (f.at_ms as usize) < self.start_ms);
        let split = self.frames.partition_point(|f| (f.at_ms as usize) < end_ms);
        if camera && !crate::camera::covers_range(&self.frames[first..split], self.start_ms, end_ms)
        {
            return Err(crate::camera::UNAVAILABLE);
        }
        let next = self.samples.split_off(count);
        let mut clip = Clip::from_input(std::mem::replace(&mut self.samples, next), RATE, false)?;
        clip.frames = self
            .frames
            .drain(..split)
            .skip(first)
            .map(|mut f| {
                f.at_ms -= self.start_ms as u32;
                f
            })
            .collect();
        self.start_ms = end_ms;
        Ok(clip)
    }
}

impl Recording {
    pub(crate) fn live_answer(&mut self, end_ms: usize) -> Result<Clip, &'static str> {
        self.meter.check_input()?;
        let clip = self.answer.split(end_ms, self.camera.is_some())?;
        self.meter.completed_ms.store(end_ms, Ordering::Release);
        Ok(clip)
    }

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
        // Keep the synthetic input clock running after its initial burst of speech.
        #[cfg(any(feature = "smoke", test))]
        if let Some(super::Source::Synthetic(source, start)) = &mut self.source
            && start.elapsed().as_millis() >= 250
        {
            self.meter.feed(source, &[0.; crate::audio::FRAME], 1);
        }
        let elapsed = status.analyzed_ms.ok_or(NO_DEVICE)?;
        if elapsed.saturating_sub(self.answer.start_ms) > 120_000 {
            return Err("This recording has ended.");
        }
        let frames = if let Some(camera) = &mut self.camera {
            camera.latest(self.meter.origin_ms.load(Ordering::Acquire), elapsed)?
        } else {
            Vec::new()
        };
        // Only retain samples actually drained for this live call.
        self.answer.samples.extend_from_slice(audio.as_flattened());
        self.answer.frames.extend_from_slice(&frames);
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
    fn a_missing_live_camera_frame_does_not_advance_the_recording() {
        let mut answer = Answer {
            samples: vec![0.2; RATE],
            ..Answer::default()
        };
        assert_eq!(
            answer.split(1000, true).err(),
            Some(crate::camera::UNAVAILABLE)
        );
        assert_eq!(answer.start_ms, 0);
        assert_eq!(answer.samples.len(), RATE);
    }

    #[test]
    fn successive_live_answers_have_separate_audio_and_camera_times() {
        let mut answer = Answer {
            samples: [vec![0.2; RATE], vec![0.4; RATE]].concat(),
            frames: (0..2000)
                .step_by(200)
                .map(|at_ms| Frame {
                    at_ms,
                    jpeg: include_bytes!("../../camera/gray.jpg").to_vec(),
                })
                .collect(),
            ..Answer::default()
        };
        for end in [0, 20, 333, 2020, 120_020, usize::MAX] {
            assert!(answer.split(end, true).is_err());
        }
        for (end, level) in [(1000, 0.2), (2000, 0.4)] {
            let clip = answer.split(end, true).unwrap();
            assert_eq!(clip.duration_ms(), 1000);
            assert!(clip.samples.iter().all(|v| *v == level));
            let times: Vec<_> = clip.frames.iter().map(|f| f.at_ms).collect();
            assert_eq!(times, [0, 200, 400, 600, 800]);
        }
        assert!(answer.frames.is_empty() && answer.samples.is_empty());
    }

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
