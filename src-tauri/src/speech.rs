mod preview;
#[cfg(all(target_os = "macos", not(feature = "smoke")))]
#[path = "speech/macos.rs"]
mod system;
#[cfg(all(windows, not(feature = "smoke")))]
#[path = "speech/windows.rs"]
mod system;

use crate::{audio::Clip, studio};
pub use preview::{Caption, Preview};
use serde::Serialize;
use std::{
    sync::{
        Arc, Mutex,
        atomic::{AtomicBool, AtomicUsize, Ordering},
    },
    time::{Duration, Instant},
};
use tauri::Manager;

const UNAVAILABLE: &str = "English speech recognition is unavailable on this device.";

#[cfg(not(any(feature = "smoke", target_os = "macos", windows)))]
mod system {
    use super::{Abort, Segment, UNAVAILABLE};

    pub fn status(_: bool) -> &'static str {
        "unavailable"
    }

    pub fn decode(_: &[i16], _: &Abort) -> Result<Vec<Segment>, &'static str> {
        Err(UNAVAILABLE)
    }
}

#[cfg(feature = "smoke")]
mod system {
    use super::{Abort, Segment, UNAVAILABLE};

    pub fn status(_: bool) -> &'static str {
        if std::env::var_os("LISANI_TEST_WAV").is_some() {
            "ready"
        } else {
            "unavailable"
        }
    }

    pub fn decode(samples: &[i16], _: &Abort) -> Result<Vec<Segment>, &'static str> {
        if status(false) != "ready" {
            return Err(UNAVAILABLE);
        }
        Ok(vec![Segment {
            start_ms: 0,
            end_ms: samples.len() / 16,
            text: "I recommend we wait until Thursday. Two customers cannot check out.".into(),
        }])
    }
}

#[tauri::command]
pub async fn speech_status() -> &'static str {
    tauri::async_runtime::spawn_blocking(|| system::status(false))
        .await
        .unwrap_or("unavailable")
}

#[tauri::command]
pub async fn request_speech_access() -> &'static str {
    tauri::async_runtime::spawn_blocking(|| system::status(true))
        .await
        .unwrap_or("unavailable")
}

#[derive(Clone, Serialize, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Segment {
    pub(crate) start_ms: usize,
    pub(crate) end_ms: usize,
    pub(crate) text: String,
}

#[derive(Debug)]
pub struct Transcript {
    pub words: String,
    segments: Vec<Segment>,
}

impl Transcript {
    pub fn new(segments: Vec<Segment>) -> Self {
        let words = segments
            .iter()
            .map(|s| s.text.as_str())
            .collect::<Vec<_>>()
            .join(" ");
        Self { words, segments }
    }
}

#[derive(Default, Clone)]
pub struct Recognizer {
    busy: Arc<Mutex<()>>,
    waiting: Arc<AtomicUsize>,
}

struct Abort<'a> {
    cancelled: &'a AtomicBool,
    preview: Option<(&'a AtomicUsize, Instant)>,
}

impl Abort<'_> {
    fn requested(&self) -> bool {
        self.cancelled.load(Ordering::Acquire)
            || self
                .preview
                .is_some_and(|(waiting, _)| waiting.load(Ordering::Acquire) > 0)
            || self.timed_out()
    }

    fn timed_out(&self) -> bool {
        self.preview
            .is_some_and(|(_, started)| started.elapsed() > Duration::from_secs(5))
    }
}

impl Recognizer {
    pub(crate) fn transcribe(&self, clip: &Clip) -> Result<Vec<Segment>, &'static str> {
        if !clip.speech_verified.load(Ordering::Acquire)
            || clip.interrupted
            || clip.duration_ms() > 120_000
        {
            return Err("Check the recording for clear speech first.");
        }
        self.waiting.fetch_add(1, Ordering::AcqRel);
        let lock = self.busy.lock();
        self.waiting.fetch_sub(1, Ordering::AcqRel);
        let _guard = lock.map_err(|_| UNAVAILABLE)?;
        let abort = Abort {
            cancelled: &clip.cancelled,
            preview: None,
        };
        Self::decode(&clip.samples, &abort)?.ok_or("This recording has ended.")
    }

    fn decode(samples: &[f32], abort: &Abort) -> Result<Option<Vec<Segment>>, &'static str> {
        if abort.requested() {
            return Ok(None);
        }
        let pcm = samples
            .iter()
            .map(|x| (x.clamp(-1., 1.) * i16::MAX as f32).round() as i16)
            .collect::<Vec<_>>();
        let result = system::decode(&pcm, abort);
        if abort.requested() {
            return Ok(None);
        }
        let duration = samples.len().div_ceil(crate::audio::RATE / 1000);
        let mut segments = result?;
        for segment in &mut segments {
            segment.end_ms = segment.end_ms.min(duration);
            segment.text = segment.text.trim().to_string();
            if segment.start_ms >= segment.end_ms || segment.text.is_empty() {
                return Err(UNAVAILABLE);
            }
        }
        Ok(Some(segments))
    }
}

#[tauri::command]
pub async fn transcribe(app: tauri::AppHandle, id: u32) -> Result<Vec<Segment>, &'static str> {
    let clip = studio::lock(&app.state::<studio::SharedStudio>())?.clip(id)?;
    let transcript = clip
        .transcript
        .get_or_try_init(|| async {
            let engine = app.state::<Recognizer>().inner().clone();
            let input = clip.clone();
            let segments = tauri::async_runtime::spawn_blocking(move || engine.transcribe(&input))
                .await
                .map_err(|_| UNAVAILABLE)??;
            Ok::<_, &'static str>(Transcript::new(segments))
        })
        .await?;
    studio::lock(&app.state::<studio::SharedStudio>())?.clip(id)?;
    Ok(transcript.segments.clone())
}
