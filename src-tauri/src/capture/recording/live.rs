use super::{NO_DEVICE, Ordering, Recording};
use crate::{
    audio::RATE,
    capture::{Pcm, Status},
};

const ENDED: &str = "This recording has ended.";

impl Recording {
    pub(crate) fn continuous(&self) -> bool {
        self.meter.continuous
    }

    pub(crate) fn clock(&self) -> Option<(u64, usize)> {
        let origin = self.meter.origin_ms.load(Ordering::Acquire);
        Some((origin, self.meter.status(0).ok()?.analyzed_ms?))
    }

    pub(crate) fn finish_stream(mut self) -> Result<Pcm, &'static str> {
        if !self.continuous() {
            return Err(ENDED);
        }
        self.stop_input();
        let tail = self.worker.join().map_err(|_| NO_DEVICE)?;
        self.meter.check_input()?;
        let mut pcm = self
            .meter
            .recent
            .lock()
            .map_err(|_| NO_DEVICE)?
            .audio(tail)?;
        pcm.resize(pcm.len().next_multiple_of(RATE / 1000), 0.);
        Ok(Pcm::encode(pcm.into_iter()))
    }

    pub(crate) fn live_status(&mut self, id: u32) -> Result<Status, &'static str> {
        if self.source.is_none() || !self.continuous() {
            return Err(ENDED);
        }
        self.meter.check_input()?;
        let (mut status, audio) = {
            let mut recent = self.meter.recent.lock().map_err(|_| NO_DEVICE)?;
            (self.meter.read(&recent, id), recent.audio(vec![])?)
        };
        #[cfg(any(feature = "smoke", test))]
        if let Some(super::Source::Synthetic(source, start)) = &mut self.source
            && start.elapsed().as_millis() >= 250
        {
            self.meter.feed(source, &[0.; crate::audio::FRAME], 1);
        }
        let elapsed = status.analyzed_ms.ok_or(NO_DEVICE)?;
        self.meter.completed_ms.store(elapsed, Ordering::Release);
        status.live = Some(Pcm::encode(audio.into_iter()));
        Ok(status)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use base64::{Engine, engine::general_purpose::STANDARD};

    #[test]
    fn flush_covers_unpolled_blocks_and_the_partial_last_block_once() {
        for read in [true, false] {
            let samples = vec![0.5; RATE / 4 + 17];
            let mut recording = Recording::fixture(&samples, true).unwrap();
            let mut audio = vec![];
            if read {
                let polled = recording.live_status(1).unwrap().live.unwrap();
                audio.extend(STANDARD.decode(polled.audio).unwrap());
            }
            audio.extend(
                STANDARD
                    .decode(recording.finish_stream().unwrap().audio)
                    .unwrap(),
            );
            let mut expected = 16384i16.to_le_bytes().repeat(samples.len());
            expected.resize(expected.len().next_multiple_of(32), 0);
            assert_eq!(audio, expected);
        }
    }

    #[test]
    fn overflow_disconnect_and_stopped_inputs_are_visible_to_the_caller() {
        let samples = vec![0.25; RATE];
        let mut recording = Recording::fixture(&samples, true).unwrap();
        let deadline = std::time::Instant::now() + std::time::Duration::from_secs(2);
        while !recording.meter.status(1).unwrap().interrupted {
            assert!(std::time::Instant::now() < deadline);
            std::thread::sleep(std::time::Duration::from_millis(1));
        }
        assert!(recording.live_status(1).is_err());
        assert!(recording.finish_stream().is_err());
        let mut private = Recording::synthetic(&samples).unwrap();
        assert!(private.live_status(1).is_err());
        assert_eq!(private.finish().unwrap().samples, samples);
        let mut active = Recording::fixture(&samples[..RATE / 4], true).unwrap();
        active.meter.interrupted.store(true, Ordering::Release);
        assert!(active.live_status(1).is_err());
        active.meter.interrupted.store(false, Ordering::Release);
        active.stop_input();
        assert!(active.live_status(1).is_err());
    }
}
