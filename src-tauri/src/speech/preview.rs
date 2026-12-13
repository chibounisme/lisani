use super::{Abort, Recognizer, Segment, UNAVAILABLE};
use crate::{audio::FRAME_MS, capture::Window};
use serde::Serialize;
use std::{
    path::Path,
    sync::{
        Mutex, TryLockError,
        atomic::{AtomicBool, Ordering},
    },
    time::Instant,
};

#[derive(Clone, Default, Serialize)]
pub struct Caption {
    pub text: String,
    pub stable: String,
    #[serde(skip)]
    pub(crate) end: usize,
}

impl Caption {
    pub(crate) fn settled(&self) -> Option<&str> {
        // A decoder pause can mark an unfinished last token stable. Wait for a following word.
        match self.text.strip_prefix(&self.stable)? {
            "" => self.stable.rsplit_once(' ').map(|(words, _)| words),
            rest if rest.starts_with(' ') => Some(self.stable.as_str()),
            _ => None,
        }
    }
}

#[derive(Default)]
pub struct Preview {
    pub cancelled: AtomicBool,
    progress: Mutex<Progress>,
}

#[derive(Default)]
struct Progress {
    shown: Caption,
    committed: String,
    start: usize,
    last: usize,
    busy: bool,
}

impl Preview {
    pub fn poll(
        &self,
        engine: &Recognizer,
        path: &Path,
        snapshot: impl FnOnce(usize, usize) -> Result<Option<Window>, &'static str>,
    ) -> Result<Caption, &'static str> {
        let mut progress = self.progress.lock().map_err(|_| UNAVAILABLE)?;
        self.check()?;
        if progress.busy {
            return Ok(progress.shown.clone());
        }
        let Some(window) = snapshot(progress.start, progress.last)? else {
            return Ok(progress.shown.clone());
        };
        let mut model = match engine.context.try_lock() {
            Ok(guard) => guard,
            Err(TryLockError::WouldBlock) => return Ok(progress.shown.clone()),
            Err(TryLockError::Poisoned(_)) => return Err(UNAVAILABLE),
        };
        progress.busy = true;
        drop(progress);
        let abort = Abort {
            cancelled: &self.cancelled,
            preview: Some((&engine.waiting, Instant::now())),
        };
        let result = Recognizer::decode(&mut model, path, &window.samples, &abort);
        drop(model);
        let mut progress = self.progress.lock().map_err(|_| UNAVAILABLE)?;
        progress.busy = false;
        self.check()?;
        if abort.timed_out() {
            return Err("Live words took too long. Finish to review the recording.");
        }
        if let Some(segments) = result? {
            progress.apply(&window, &segments);
        }
        Ok(progress.shown.clone())
    }

    pub(crate) fn retains(&self, proposed: &str) -> bool {
        self.progress.lock().is_ok_and(|progress| {
            self.check().is_ok()
                && progress
                    .shown
                    .text
                    .strip_prefix(proposed)
                    .is_some_and(|rest| rest.is_empty() || rest.starts_with(' '))
        })
    }

    #[cfg(feature = "smoke")]
    pub(crate) fn contains_word(&self, expected: &str) -> bool {
        self.progress.lock().is_ok_and(|progress| {
            self.check().is_ok()
                && progress
                    .shown
                    .text
                    .split(|c: char| !c.is_alphanumeric())
                    .any(|word| word.eq_ignore_ascii_case(expected))
        })
    }

    fn check(&self) -> Result<(), &'static str> {
        if self.cancelled.load(Ordering::Acquire) {
            return Err("This recording has ended.");
        }
        Ok(())
    }
}

impl Progress {
    fn apply(&mut self, window: &Window, segments: &[Segment]) {
        if window.start > self.start {
            if window.start >= self.last {
                self.committed.clone_from(&self.shown.text);
            }
            self.start = window.start;
        }
        self.last = window.end;
        if segments.is_empty() {
            return;
        }
        let mut text = self.committed.clone();
        for (index, segment) in segments.iter().enumerate() {
            for word in segment.text.split_whitespace() {
                if !text.is_empty() {
                    text.push(' ');
                }
                text.push_str(word);
            }
            if (window.end - window.start) * FRAME_MS >= 8000 && index + 1 < segments.len() {
                self.start = window.start + segment.end_ms / FRAME_MS;
                self.committed.clone_from(&text);
            }
        }
        if window.paused {
            self.committed.clone_from(&text);
            self.start = window.end;
        }
        let agreed = text
            .split_whitespace()
            .zip(self.shown.text.split_whitespace())
            .take_while(|(next, previous)| next == previous)
            .map(|(word, _)| word)
            .collect::<Vec<_>>()
            .join(" ");
        let stable = if agreed.len() > self.committed.len() {
            agreed
        } else {
            self.committed.clone()
        };
        self.shown = Caption {
            text,
            stable,
            end: window.end,
        };
    }
}

#[cfg(feature = "smoke")]
#[test]
fn a_cancelled_or_empty_preview_cannot_pass_the_hidden_window_check() {
    let preview = Preview::default();
    assert!(!preview.contains_word("Thursday"));
    preview.progress.lock().unwrap().shown.text = "Wait until THURSDAY.".into();
    assert!(preview.contains_word("Thursday"));
    assert!(!preview.contains_word("Thurs"));
    preview.cancelled.store(true, Ordering::Release);
    assert!(!preview.contains_word("Thursday"));
}

#[cfg(test)]
mod tests;
