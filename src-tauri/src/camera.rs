use base64::{Engine as _, engine::general_purpose::STANDARD};
use serde::{Serialize, Serializer};
use std::time::{Duration, Instant};

#[cfg(all(target_os = "macos", not(any(test, feature = "smoke"))))]
mod macos;
pub(crate) mod sharing;
pub use sharing::*;
#[cfg(test)]
mod tests;

pub const MAX_FRAMES: usize = 600;
pub const MAX_FRAME_BYTES: usize = 32 * 1024;
pub const MAX_CLIP_BYTES: usize = 8 * 1024 * 1024;
pub(crate) const UNAVAILABLE: &str = "error.checkCamera";

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Frame {
    pub at_ms: u32,
    #[serde(serialize_with = "encode")]
    pub jpeg: Vec<u8>,
}

fn encode<S: Serializer>(jpeg: &[u8], serializer: S) -> Result<S::Ok, S::Error> {
    serializer.serialize_str(&STANDARD.encode(jpeg))
}

// History also checks the byte and time limits before returning saved frames.
pub fn valid_frames(frames: &[Frame], duration_ms: usize) -> bool {
    if frames.is_empty() || frames.len() > MAX_FRAMES {
        return false;
    }
    let mut bytes = 0;
    let mut previous = None;
    frames.iter().all(|frame| {
        let ordered = previous
            .replace(frame.at_ms)
            .is_none_or(|ms| frame.at_ms > ms);
        let jpeg = &frame.jpeg;
        bytes += jpeg.len();
        ordered
            && (frame.at_ms as usize) < duration_ms
            && (5..=MAX_FRAME_BYTES).contains(&jpeg.len())
            && bytes <= MAX_CLIP_BYTES
            && jpeg.starts_with(&[0xff, 0xd8])
            && jpeg.ends_with(&[0xff, 0xd9])
    })
}

pub(crate) enum Choice {
    Off(u32),
    Pending(u32),
    On(u32),
}

impl Choice {
    pub(crate) fn attempt(&self) -> u32 {
        match *self {
            Self::Off(attempt) | Self::Pending(attempt) | Self::On(attempt) => attempt,
        }
    }
}

pub struct Capture {
    last_read: Instant,
    #[cfg(all(target_os = "macos", not(any(test, feature = "smoke"))))]
    stream: macos::Stream,
    #[cfg(any(test, feature = "smoke"))]
    previous: Option<u32>,
    // Release the device only after Stream::drop has finished stopRunning().
    _lease: tokio::sync::MutexGuard<'static, ()>,
}

// Live frames cross IPC as a little-endian microphone clock offset followed by JPEG.
#[cfg(any(target_os = "macos", test, feature = "smoke"))]
fn preview_packet(at_ms: u32, jpeg: &[u8]) -> Vec<u8> {
    let mut packet = Vec::with_capacity(4 + jpeg.len());
    packet.extend_from_slice(&at_ms.to_le_bytes());
    packet.extend_from_slice(jpeg);
    packet
}

impl Capture {
    pub(crate) fn stale(&self, now: Instant) -> bool {
        now.duration_since(self.last_read) >= Duration::from_secs(3)
    }

    pub(crate) fn stop(self) {
        #[cfg(all(target_os = "macos", not(any(test, feature = "smoke"))))]
        tauri::async_runtime::spawn_blocking(move || drop(self));
    }

    fn open(_lease: tokio::sync::MutexGuard<'static, ()>) -> Result<Self, &'static str> {
        #[cfg(all(not(target_os = "macos"), not(any(test, feature = "smoke"))))]
        return Err(UNAVAILABLE);
        #[cfg(all(target_os = "macos", not(any(test, feature = "smoke"))))]
        let stream = macos::Stream::open()?;
        #[cfg(any(target_os = "macos", test, feature = "smoke"))]
        Ok(Self {
            last_read: Instant::now(),
            #[cfg(not(any(test, feature = "smoke")))]
            stream,
            #[cfg(any(test, feature = "smoke"))]
            previous: None,
            _lease,
        })
    }

    fn latest(&mut self, _origin: u64, _elapsed: usize) -> Result<Vec<u8>, &'static str> {
        self.last_read = Instant::now();
        #[cfg(all(target_os = "macos", not(any(test, feature = "smoke"))))]
        {
            self.stream.latest(_origin)
        }
        #[cfg(all(not(target_os = "macos"), not(any(test, feature = "smoke"))))]
        {
            Err(UNAVAILABLE)
        }
        #[cfg(any(test, feature = "smoke"))]
        {
            let tick = _elapsed.saturating_sub(1).saturating_mul(60) / 1000;
            let at_ms = u32::try_from(tick * 1000 / 60).map_err(|_| UNAVAILABLE)?;
            if _elapsed == 0 || self.previous == Some(at_ms) {
                return Ok(Vec::new());
            }
            self.previous = Some(at_ms);
            Ok(preview_packet(at_ms, include_bytes!("camera/gray.jpg")))
        }
    }
}
