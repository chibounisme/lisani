use crate::{
    audio::Clip,
    conversation::Session,
    studio::{SharedStudio, Studio, lock},
};
use base64::{Engine as _, engine::general_purpose::STANDARD};
use serde::{Serialize, Serializer};
use std::sync::{Arc, atomic::Ordering};
use tauri::State;

#[cfg(all(target_os = "macos", not(feature = "smoke")))]
mod macos;
mod stream;
#[cfg(test)]
mod tests;

pub const MAX_FRAMES: usize = 600;
pub const MAX_FRAME_BYTES: usize = 32 * 1024;
pub const MAX_CLIP_BYTES: usize = 8 * 1024 * 1024;
pub(crate) const UNAVAILABLE: &str =
    "Camera unavailable. Check access or turn the camera off and try again.";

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
    Off,
    Pending(Arc<()>),
    On,
}

async fn permission() -> bool {
    #[cfg(all(target_os = "macos", not(feature = "smoke")))]
    return tauri::async_runtime::spawn_blocking(macos::request)
        .await
        .unwrap_or(false);
    #[cfg(any(not(target_os = "macos"), feature = "smoke"))]
    return cfg!(feature = "smoke");
}

#[tauri::command]
pub async fn camera_access(
    state: State<'_, SharedStudio>,
    id: u32,
    confirmed: bool,
) -> Result<bool, &'static str> {
    change(&state, id, confirmed, permission()).await
}

async fn change(
    state: &SharedStudio,
    id: u32,
    confirmed: bool,
    request: impl Future<Output = bool>,
) -> Result<bool, &'static str> {
    let token = Arc::new(());
    {
        let mut studio = lock(state)?;
        let Some(choice) = Session::camera_choice(&mut studio, id) else {
            return Ok(false);
        };
        if !confirmed {
            *choice = Choice::Off;
            return Ok(false);
        }
        if !matches!(choice, Choice::Off) {
            return Ok(matches!(choice, Choice::On));
        }
        *choice = Choice::Pending(token.clone());
    }
    // The OS prompt may outlive a cancellation, the conversation or the window.
    let granted = request.await;
    let mut studio = lock(state)?;
    let Some(choice) = Session::camera_choice(&mut studio, id) else {
        return Ok(false);
    };
    if !matches!(choice, Choice::Pending(pending) if Arc::ptr_eq(pending, &token)) {
        return Ok(false);
    }
    *choice = if granted { Choice::On } else { Choice::Off };
    Ok(granted)
}

pub struct Capture {
    #[cfg(all(target_os = "macos", not(feature = "smoke")))]
    stream: Option<macos::Stream>,
    frames: Vec<Frame>,
}

impl Capture {
    pub fn start() -> Result<Self, &'static str> {
        #[cfg(all(not(target_os = "macos"), not(feature = "smoke")))]
        return Err(UNAVAILABLE);
        #[cfg(any(target_os = "macos", feature = "smoke"))]
        Ok(Self {
            #[cfg(not(feature = "smoke"))]
            stream: Some(macos::Stream::open()?),
            frames: Vec::new(),
        })
    }

    pub fn stop(&mut self, _origin_ms: u64) {
        #[cfg(all(target_os = "macos", not(feature = "smoke")))]
        if let Some(stream) = self.stream.take() {
            self.frames = stream.stop(_origin_ms);
        }
    }

    pub fn finish(mut self, duration_ms: usize) -> Result<Vec<Frame>, &'static str> {
        #[cfg(feature = "smoke")]
        {
            self.frames = (0..duration_ms)
                .step_by(200)
                .take(MAX_FRAMES)
                .map(|at| Frame {
                    at_ms: at as u32,
                    jpeg: include_bytes!("camera/gray.jpg").to_vec(),
                })
                .collect();
        }
        // Never silently downgrade a camera take when the camera stopped delivering.
        self.frames.retain(|f| (f.at_ms as usize) < duration_ms);
        if !covered(&self.frames, duration_ms) {
            return Err(UNAVAILABLE);
        }
        Ok(self.frames)
    }
}

fn covered(frames: &[Frame], duration_ms: usize) -> bool {
    covers_range(frames, 0, duration_ms)
}

pub(crate) fn covers_range(frames: &[Frame], start: usize, end: usize) -> bool {
    const MAX_GAP: usize = 1_500;
    valid_frames(frames, end)
        && (start..=start + MAX_GAP).contains(&(frames[0].at_ms as usize))
        && end - frames[frames.len() - 1].at_ms as usize <= MAX_GAP
        && frames
            .windows(2)
            .all(|p| (p[1].at_ms - p[0].at_ms) as usize <= MAX_GAP)
}

#[derive(Serialize)]
pub struct Media {
    audio: String,
    pub(crate) frames: Vec<Frame>,
}

fn current(studio: &Studio, id: u32) -> Result<(Arc<Clip>, bool), &'static str> {
    studio.session.check()?;
    let clip = studio.clip(id)?;
    let has_camera = !clip.frames.is_empty();
    let session = studio
        .conversation
        .as_ref()
        .ok_or("This recording has ended.")?;
    if !studio.in_practice
        || (studio.capturing() && session.live_id.is_none())
        || !session.can_record()
        || session.recording != Some(id)
        || session.camera() != has_camera
    {
        return Err("This recording has ended.");
    }
    Ok((clip, session.live_id.is_some()))
}

fn media(clip: &Clip, streamed: bool) -> Result<Media, &'static str> {
    if clip.cancelled.load(Ordering::Acquire) || clip.interrupted || clip.duration_ms() > 120_000 {
        return Err("Choose an uninterrupted recording of up to two minutes.");
    }
    if !clip.speech_verified.load(Ordering::Acquire) {
        return Err("Check the recording for clear speech before sending.");
    }
    if !clip.frames.is_empty() && !covered(&clip.frames, clip.duration_ms()) {
        return Err(UNAVAILABLE);
    }
    // Live audio already left through the meter. Only the review frames are needed now.
    let samples = if streamed {
        &[][..]
    } else {
        clip.samples.as_slice()
    };
    Ok(Media::encode(samples.iter().copied(), clip.frames.clone()))
}

#[tauri::command]
pub async fn live_media(state: State<'_, SharedStudio>, id: u32) -> Result<Media, &'static str> {
    let (clip, streamed) = current(&*lock(&state)?, id)?;
    let result = tauri::async_runtime::spawn_blocking(move || media(&clip, streamed))
        .await
        .map_err(|_| "Couldn’t read the recording.")??;
    // Discard, reload or another take can invalidate this read while encoding.
    let mut studio = lock(&state)?;
    current(&studio, id)?;
    studio
        .conversation
        .as_mut()
        .ok_or("This recording has ended.")?
        .consume(id)?;
    Ok(result)
}
