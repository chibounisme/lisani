#[cfg(feature = "smoke")]
mod smoke;
#[cfg(feature = "smoke")]
pub use smoke::{check_cleared, has_caption, verify, verify_caption};
#[cfg(target_os = "macos")]
mod macos;
mod placement;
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

use crate::shortcut::Insertion;

pub(crate) const LABEL: &str = "indicator";
const UNAVAILABLE: &str = "Use the dictation controls in the tray.";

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
    words: String,
    clipping: bool,
    writing: Insertion,
}

#[derive(Default)]
struct Session {
    id: u64,
    frame: Option<Frame>,
    shown: bool,
    anchor: Anchor,
}

impl Session {
    fn begin(&mut self, appearance: Appearance) -> Result<u64, &'static str> {
        if self.frame.is_some() {
            return Err(UNAVAILABLE);
        }
        self.id = self.id.wrapping_add(1);
        self.frame = Some(Frame {
            appearance,
            ..Frame::default()
        });
        self.shown = false;
        Ok(self.id)
    }

    fn end(&mut self, id: u64) {
        if self.id == id {
            self.frame = None;
            self.anchor = Anchor::default();
        }
    }

    fn update(
        &mut self,
        phase: &str,
        levels: &[f32],
        words: &str,
        clipping: bool,
        writing: Insertion,
    ) {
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
            current.levels = levels[levels.len().saturating_sub(48)..]
                .iter()
                .filter(|n| n.is_finite())
                .map(|n| n.clamp(0.0, 1.0))
                .collect();
            let start = words.char_indices().rev().nth(95).map_or(0, |(i, _)| i);
            current.words = words[start..].to_owned();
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

pub fn show(app: &AppHandle, appearance: Appearance, anchor: Anchor) -> Result<(), &'static str> {
    let display = app.state::<Display>();
    let id = {
        let mut session = display.0.lock().map_err(|_| UNAVAILABLE)?;
        let id = session.begin(appearance)?;
        session.anchor = anchor;
        id
    };
    let window = match window::build(app) {
        Ok(window) => window,
        Err(error) => {
            display.0.lock().map_err(|_| UNAVAILABLE)?.end(id);
            return Err(error);
        }
    };
    let handle = app.clone();
    window.on_window_event(move |event| {
        if matches!(event, tauri::WindowEvent::Destroyed)
            && let Ok(mut session) = handle.state::<Display>().0.lock()
        {
            session.end(id);
        }
    });
    if !display.active(id) {
        let _ = window.destroy();
        return Err(UNAVAILABLE);
    }
    Ok(())
}

pub fn frame(
    app: &AppHandle,
    phase: &str,
    levels: &[f32],
    words: &str,
    clipping: bool,
    writing: Insertion,
) {
    if let Ok(mut session) = app.state::<Display>().0.lock() {
        session.update(phase, levels, words, clipping, writing);
    }
}

pub fn hide(app: &AppHandle) {
    if let Ok(mut session) = app.state::<Display>().0.lock() {
        let id = session.id;
        session.end(id);
    }
    if let Some(window) = app.get_webview_window(LABEL) {
        let _ = window.hide();
        let _ = window.destroy();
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
        let mut session = display.0.lock().map_err(|_| UNAVAILABLE)?;
        let reveal = !session.shown && session.frame.is_some();
        session.shown = true;
        (session.id, reveal, session.frame.clone(), session.anchor)
    };
    if frame.is_some() {
        window::update(window, id, anchor, reveal)?;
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
