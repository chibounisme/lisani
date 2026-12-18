use super::{Clip, Route, openai};
use std::sync::atomic::Ordering;

pub(super) enum Input<'a> {
    Opening,
    Audio(&'a [f32]),
    Text(&'a str),
    Feedback {
        prompt: String,
        scene: serde_json::Value,
        answers: u32,
    },
}

impl<'a> Input<'a> {
    pub(super) fn recorded(route: Route, clip: &'a Clip) -> Result<Self, &'static str> {
        if clip.cancelled.load(Ordering::Acquire)
            || clip.interrupted
            || clip.duration_ms() > 120_000
        {
            return Err("Choose an uninterrupted recording of up to two minutes.");
        }
        if !clip.speech_verified.load(Ordering::Acquire) {
            return Err("Check the recording for clear speech before sending.");
        }
        if route == Route::Realtime {
            return Ok(Self::Audio(&clip.samples));
        }
        let words = &clip
            .transcript
            .get()
            .ok_or("Check the transcript before sending.")?
            .words;
        if words.trim().is_empty()
            || words.len() > 8192
            || words.contains('\0')
            || openai::contains_credential(words)
        {
            return Err("Record a short answer without any API keys.");
        }
        Ok(Self::Text(words))
    }
}
