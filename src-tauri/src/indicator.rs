#[cfg(feature = "smoke")]
mod smoke;
#[cfg(feature = "smoke")]
pub use smoke::{check_cleared, has_signal, verify, verify_signal};
#[cfg(target_os = "macos")]
mod macos;
mod placement;
mod presentation;
pub(crate) use presentation::{hide, show};
#[cfg(test)]
mod tests;
mod window;
pub(crate) use placement::Anchor;
#[cfg(target_os = "macos")]
pub(crate) use placement::Rect;

impl Anchor {
    pub fn capture() -> Self {
        if cfg!(any(test, feature = "smoke")) {
            return Self::default();
        }
        #[cfg(target_os = "macos")]
        return macos::capture();
        #[cfg(windows)]
        return window::foreground();
        #[cfg(not(any(target_os = "macos", windows)))]
        Self::default()
    }
}

use serde::{Deserialize, Serialize};
use std::sync::Mutex;
use tauri::{AppHandle, Manager, State, WebviewWindow};
use tokio::sync::watch;

use crate::shortcut::Insertion;

pub(crate) const LABEL: &str = "indicator";
const UNAVAILABLE: &str = "Lisani couldn’t show the dictation controls. Try again.";

#[derive(Clone, Copy, Default, PartialEq, PartialOrd, Eq, Ord, Serialize)]
#[serde(rename_all = "lowercase")]
enum Phase {
    #[default]
    Opening,
    Recording,
    Finishing,
}

#[derive(Clone, Copy, Default, Deserialize, Serialize)]
#[serde(rename_all = "lowercase")]
enum Theme {
    #[default]
    System,
    Light,
    Dark,
}

#[derive(Clone, Copy, Default, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Appearance {
    theme: Theme,
    large_text: bool,
}

#[derive(Clone, Default, Serialize)]
pub struct Frame {
    appearance: Appearance,
    phase: Phase,
    levels: Vec<f32>,
    clipping: bool,
    writing: Insertion,
}

#[derive(Clone, Copy, PartialEq)]
enum Signal {
    Check,
    Frame,
}

#[derive(Default)]
struct Session {
    id: u64,
    frame: Option<Frame>,
    shown: bool,
    frames: Option<watch::Sender<Signal>>,
    anchor: Anchor,
}

impl Session {
    fn begin(
        &mut self,
        appearance: Appearance,
    ) -> Result<(u64, watch::Receiver<Signal>), &'static str> {
        if self.frame.is_some() {
            return Err(UNAVAILABLE);
        }
        self.id = self.id.wrapping_add(1);
        self.frame = Some(Frame {
            appearance,
            ..Frame::default()
        });
        self.shown = false;
        let (frames, receipt) = watch::channel(Signal::Check);
        self.frames = Some(frames);
        Ok((self.id, receipt))
    }

    fn presented(&mut self, id: u64, success: bool) {
        if self.id != id || self.shown || self.frame.is_none() {
            return;
        }
        if success {
            self.shown = true;
            self.signal(Signal::Frame);
        } else {
            self.end(id);
        }
    }

    fn signal(&self, signal: Signal) {
        if self.shown
            && let Some(frames) = &self.frames
        {
            frames.send_replace(signal);
        }
    }

    fn end(&mut self, id: u64) -> bool {
        if self.id != id || self.frame.take().is_none() {
            return false;
        }
        self.anchor = Anchor::default();
        self.frames = None;
        std::mem::take(&mut self.shown)
    }

    fn update(&mut self, phase: &str, levels: &[f32], clipping: bool, writing: Insertion) {
        let Some(current) = &mut self.frame else {
            return;
        };
        let phase = match phase {
            "opening" => Phase::Opening,
            "recording" => Phase::Recording,
            "finishing" => Phase::Finishing,
            _ => return,
        };
        if phase < current.phase {
            return;
        }
        *current = Frame {
            phase,
            appearance: current.appearance,
            ..Default::default()
        };
        if phase == Phase::Recording {
            current.clipping = clipping;
            current.writing = writing;
            current.levels = levels
                .iter()
                .take(crate::capture::BANDS)
                .map(|n| {
                    if n.is_finite() {
                        n.clamp(0.0, 1.0)
                    } else {
                        0.0
                    }
                })
                .collect();
        }
    }

    fn action(&self, cancel: bool) -> Result<&'static str, &'static str> {
        let current = self.frame.as_ref().ok_or(UNAVAILABLE)?;
        if cancel {
            Ok("dictation-cancel")
        } else if current.phase == Phase::Recording {
            Ok("dictation-stop")
        } else {
            Err(UNAVAILABLE)
        }
    }
}

#[derive(Default)]
pub struct Display(Mutex<Session>);

impl Display {
    fn active(&self, id: u64) -> bool {
        self.0.lock().is_ok_and(|s| s.id == id && s.frame.is_some())
    }
}

pub fn frame(app: &AppHandle, phase: &str, levels: &[f32], clipping: bool, writing: Insertion) {
    if let Ok(mut session) = app.state::<Display>().0.lock() {
        session.update(phase, levels, clipping, writing);
    }
}

#[cfg(target_os = "macos")]
pub fn renderer_terminated(app: &AppHandle) {
    // Tauri resolves this callback by label, which a newer bar may already be using.
    if let Ok(session) = app.state::<Display>().0.lock() {
        session.signal(Signal::Check);
    }
}

#[tauri::command]
pub fn indicator_state(
    window: WebviewWindow,
    display: State<'_, Display>,
) -> Result<Option<Frame>, &'static str> {
    if window.label() != LABEL {
        return Err(UNAVAILABLE);
    }
    let (id, reveal, frame, anchor) = {
        let session = display.0.lock().map_err(|_| UNAVAILABLE)?;
        let reveal = !session.shown && session.frame.is_some();
        session.signal(Signal::Frame);
        (session.id, reveal, session.frame.clone(), session.anchor)
    };
    if frame.is_some()
        && let Err(error) = window::update(window, id, anchor, reveal)
    {
        if reveal && let Ok(mut session) = display.0.lock() {
            session.presented(id, false);
        }
        return Err(error);
    }
    Ok(frame)
}

#[tauri::command]
pub fn indicator_stop(
    window: WebviewWindow,
    display: State<'_, Display>,
    cancel: bool,
) -> Result<(), &'static str> {
    if window.label() != LABEL {
        return Err(UNAVAILABLE);
    }
    let action = display.0.lock().map_err(|_| UNAVAILABLE)?.action(cancel)?;
    crate::dictation::trigger(window.app_handle(), action).map_err(|_| UNAVAILABLE)
}
