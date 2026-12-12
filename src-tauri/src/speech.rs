mod preview;
pub use preview::{Caption, Preview};

use crate::{
    audio::{Clip, RATE},
    model, studio,
};
use serde::Serialize;
use std::{
    ffi::c_void,
    path::Path,
    sync::{
        Arc, Mutex,
        atomic::{AtomicBool, AtomicUsize, Ordering},
    },
    time::{Duration, Instant},
};
use tauri::Manager;
use whisper_rs::{FullParams, SamplingStrategy, WhisperContext, WhisperContextParameters};

const UNAVAILABLE: &str =
    "Local transcription is unavailable. Type what you said or use a prepared question.";

#[derive(Serialize, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Segment {
    start_ms: usize,
    end_ms: usize,
    pub(crate) text: String,
}

#[derive(Default, Clone)]
pub struct Recognizer {
    context: Arc<Mutex<Option<WhisperContext>>>,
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

fn load(path: &Path) -> Result<WhisperContext, &'static str> {
    whisper_rs::install_logging_hooks();
    let bytes = model::read(path)?;
    let mut parameters = WhisperContextParameters::default();
    parameters.use_gpu(false);
    WhisperContext::new_from_buffer_with_params(&bytes, parameters).map_err(|_| UNAVAILABLE)
}

unsafe extern "C" fn cancelled(flag: *mut c_void) -> bool {
    // The synchronous decoder joins its workers before the borrowed abort conditions expire.
    unsafe { (*flag.cast::<Abort>()).requested() }
}

impl Recognizer {
    pub fn remove(&self, path: &Path) -> Result<(), &'static str> {
        let mut guard = self
            .context
            .try_lock()
            .map_err(|_| "Finish the current transcription first.")?;
        match std::fs::remove_file(path) {
            Ok(()) => {}
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => {}
            Err(_) => return Err("Couldn’t remove the English model. Check file permissions."),
        }
        *guard = None;
        Ok(())
    }

    pub(crate) fn transcribe(
        &self,
        path: &Path,
        clip: &Clip,
    ) -> Result<Vec<Segment>, &'static str> {
        if clip.interrupted || clip.duration_ms() < 500 || clip.cancelled.load(Ordering::Acquire) {
            return Ok(vec![]);
        }
        self.waiting.fetch_add(1, Ordering::AcqRel);
        let model = self.context.lock();
        self.waiting.fetch_sub(1, Ordering::AcqRel);
        let mut model = model.map_err(|_| UNAVAILABLE)?;
        let abort = Abort {
            cancelled: &clip.cancelled,
            preview: None,
        };
        Ok(Self::decode(&mut model, path, &clip.samples, &abort)?.unwrap_or_default())
    }

    fn decode(
        model: &mut Option<WhisperContext>,
        path: &Path,
        samples: &[f32],
        abort: &Abort<'_>,
    ) -> Result<Option<Vec<Segment>>, &'static str> {
        if abort.requested() {
            return Ok(None);
        }
        let context = match model.as_ref() {
            Some(ctx) => ctx,
            None => model.insert(load(path)?),
        };
        if abort.requested() {
            return Ok(None);
        }
        let mut state = context.create_state().map_err(|_| UNAVAILABLE)?;
        let mut params = FullParams::new(SamplingStrategy::Greedy { best_of: 1 });
        params.set_language(Some("en"));
        params.set_n_threads(4);
        params.set_temperature(0.0);
        params.set_temperature_inc(0.0);
        params.set_no_context(true);
        params.set_suppress_nst(true);
        params.set_print_special(false);
        params.set_print_progress(false);
        params.set_print_realtime(false);
        params.set_print_timestamps(false);
        // No callback outlives full(). The native callback reads the borrowed conditions only.
        unsafe {
            params.set_abort_callback_user_data(std::ptr::from_ref(abort).cast_mut().cast());
            params.set_abort_callback(Some(cancelled));
        }
        let decoded = state.full(params, samples);
        if abort.requested() {
            return Ok(None);
        }
        decoded.map_err(|_| UNAVAILABLE)?;
        let mut segments = Vec::new();
        for segment in state.as_iter() {
            let text = segment
                .to_str_lossy()
                .map_err(|_| UNAVAILABLE)?
                .trim()
                .to_string();
            let start_ms = segment.start_timestamp().max(0) as usize * 10;
            let end_ms = (segment.end_timestamp().max(0) as usize * 10)
                .min(samples.len().div_ceil(RATE / 1000));
            if !text.is_empty() && end_ms > start_ms && segment.no_speech_probability() < 0.65 {
                segments.push(Segment {
                    start_ms,
                    end_ms,
                    text,
                });
            }
        }
        Ok(Some(segments))
    }
}

#[tauri::command]
pub async fn transcribe(app: tauri::AppHandle, id: u32) -> Result<Vec<Segment>, &'static str> {
    let clip = studio::lock(&app.state::<studio::SharedStudio>())?.clip(id)?;
    let engine = app.state::<Recognizer>().inner().clone();
    let path = model::path(&app)?;
    tauri::async_runtime::spawn_blocking(move || engine.transcribe(&path, &clip))
        .await
        .map_err(|_| UNAVAILABLE)?
}

#[cfg(test)]
pub fn synthetic_voice() -> Vec<f32> {
    let file = std::env::var_os("LISANI_TEST_WAV").expect("run npm run test:speech");
    hound::WavReader::open(file)
        .unwrap()
        .into_samples::<i16>()
        .map(|value| f32::from(value.unwrap()) / 32768.0)
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::audio::RATE;
    use std::time::Instant;

    #[test]
    #[ignore = "uses the local synthetic voice fixture and downloaded test model"]
    fn local_audio_keeps_the_date_and_reason() {
        let clip = Clip::from_input(synthetic_voice(), RATE, false).unwrap();
        let model = model::fixture_path();
        let metrics = crate::delivery::measure(&clip).unwrap();
        assert_eq!(metrics.signal, crate::delivery::Signal::Usable);
        let engine = Recognizer::default();
        let now = Instant::now();
        let words = engine.transcribe(&model, &clip).unwrap();
        eprintln!(
            "Cold transcription of {} ms took {:?}",
            clip.duration_ms(),
            now.elapsed()
        );
        let text = words
            .iter()
            .map(|w| w.text.to_lowercase())
            .collect::<Vec<_>>()
            .join(" ");
        assert!(text.contains("thursday") && text.contains("customers"));
        assert!(
            words
                .iter()
                .all(|s| s.start_ms < s.end_ms && s.end_ms <= clip.duration_ms())
        );
        let now = Instant::now();
        assert!(engine.transcribe(&model, &clip).unwrap() == words);
        eprintln!("Warm transcription took {:?}", now.elapsed());
    }
}
