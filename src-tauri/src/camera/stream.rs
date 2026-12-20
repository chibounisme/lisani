use super::{Capture, Frame, Media, STANDARD, UNAVAILABLE};
use base64::Engine;

impl Media {
    pub(crate) fn encode(samples: impl Iterator<Item = f32>, frames: Vec<Frame>) -> Self {
        let pcm: Vec<_> = samples
            .flat_map(|s| ((s.clamp(-1.0, 1.0) * i16::MAX as f32).round() as i16).to_le_bytes())
            .collect();
        Self {
            audio: STANDARD.encode(pcm),
            frames,
        }
    }
}

impl Capture {
    // The final recording still needs every frame. Publish only the latest new image here.
    pub(crate) fn latest(
        &mut self,
        _origin: u64,
        _elapsed: usize,
    ) -> Result<Vec<Frame>, &'static str> {
        #[cfg(all(target_os = "macos", not(feature = "smoke")))]
        {
            self.stream.as_mut().ok_or(UNAVAILABLE)?.latest(_origin)
        }
        #[cfg(all(not(target_os = "macos"), not(feature = "smoke")))]
        {
            Err(UNAVAILABLE)
        }
        #[cfg(feature = "smoke")]
        {
            let at_ms =
                u32::try_from(_elapsed.saturating_sub(1) / 200 * 200).map_err(|_| UNAVAILABLE)?;
            if _elapsed == 0 || self.frames.last().is_some_and(|f| f.at_ms == at_ms) {
                return Ok(Vec::new());
            }
            let frame = Frame {
                at_ms,
                jpeg: include_bytes!("gray.jpg").to_vec(),
            };
            self.frames = vec![frame.clone()];
            Ok(vec![frame])
        }
    }
}
