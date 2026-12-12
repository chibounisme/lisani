use crate::{audio::Clip, model, studio};
use serde::Serialize;
use std::{
    ffi::c_void,
    path::Path,
    sync::{
        Arc, Mutex,
        atomic::{AtomicBool, Ordering},
    },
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
    text: String,
}

#[derive(Default, Clone)]
pub struct Recognizer(Arc<Mutex<Option<WhisperContext>>>);

fn load(path: &Path) -> Result<WhisperContext, &'static str> {
    whisper_rs::install_logging_hooks();
    let bytes = model::read(path)?;
    let mut parameters = WhisperContextParameters::default();
    parameters.use_gpu(false);
    WhisperContext::new_from_buffer_with_params(&bytes, parameters).map_err(|_| UNAVAILABLE)
}

unsafe extern "C" fn cancelled(flag: *mut c_void) -> bool {
    // The caller keeps the clip alive until the synchronous decoder has joined its workers.
    unsafe { (*flag.cast::<AtomicBool>()).load(Ordering::Acquire) }
}

impl Recognizer {
    pub fn remove(&self, path: &Path) -> Result<(), &'static str> {
        let mut guard = self
            .0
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

    fn transcribe(&self, path: &Path, clip: &Clip) -> Result<Vec<Segment>, &'static str> {
        if clip.interrupted || clip.duration_ms() < 500 || clip.cancelled.load(Ordering::Acquire) {
            return Ok(vec![]);
        }
        let mut model = self.0.lock().map_err(|_| UNAVAILABLE)?;
        if clip.cancelled.load(Ordering::Acquire) {
            return Ok(vec![]);
        }
        let context = match model.as_ref() {
            Some(ctx) => ctx,
            None => model.insert(load(path)?),
        };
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
        // No callback outlives full(). The flag is read atomically, never mutated through the raw pointer.
        unsafe {
            params.set_abort_callback_user_data(
                std::ptr::from_ref(&clip.cancelled).cast_mut().cast(),
            );
            params.set_abort_callback(Some(cancelled));
        }
        let decoded = state.full(params, &clip.samples);
        if clip.cancelled.load(Ordering::Acquire) {
            return Ok(vec![]);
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
            let end_ms = (segment.end_timestamp().max(0) as usize * 10).min(clip.duration_ms());
            if !text.is_empty() && end_ms > start_ms && segment.no_speech_probability() < 0.65 {
                segments.push(Segment {
                    start_ms,
                    end_ms,
                    text,
                });
            }
        }
        Ok(segments)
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
mod tests {
    use super::*;
    use crate::audio::RATE;
    use std::time::Instant;

    #[test]
    #[ignore = "uses the locally generated macOS voice fixture and downloaded test model"]
    fn local_audio_keeps_the_date_and_reason() {
        let file = std::env::var_os("LISANI_TEST_WAV").expect("run npm run test:speech");
        let input = hound::WavReader::open(file)
            .unwrap()
            .into_samples::<i16>()
            .map(|v| f32::from(v.unwrap()) / 32768.0)
            .collect::<Vec<_>>();
        let clip = Clip::from_input(input.clone(), RATE, false).unwrap();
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
        assert_eq!(engine.transcribe(&model, &clip).unwrap(), words);
        eprintln!("Warm transcription took {:?}", now.elapsed());
    }
}
