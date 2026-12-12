use super::{Dictation, Gate, Gesture};
use crate::{indicator, selection, shortcut, studio, tray};
use tauri::{AppHandle, Emitter, Manager};

pub(super) enum Action {
    Forward,
    Cancel,
    Stop(studio::Session),
    Reveal,
}

impl Gate {
    fn blocked(&self) -> bool {
        self.pressed.is_none() && self.active.as_ref().is_none_or(|run| !run.external)
    }

    pub(super) fn decline(&mut self) -> bool {
        self.active.is_none() && self.pressed.take().is_some()
    }

    pub(super) fn stop(&mut self, event: &str) -> Action {
        if event == "dictate-hold" || (event == "dictation-release" && !self.hold) {
            return Action::Forward;
        }
        self.pressed = None;
        let Some(run) = self.active.as_ref().filter(|run| run.external) else {
            return Action::Forward;
        };
        if !run.started || event == "dictation-cancel" {
            run.session.cancel();
            return Action::Cancel;
        }
        Action::Stop(run.session.clone())
    }
}

pub fn trigger(app: &AppHandle, event: &str) -> tauri::Result<()> {
    let studio = app.state::<studio::SharedStudio>();
    let pressed = matches!(event, "dictate" | "dictate-hold");
    let idle = pressed && studio.lock().is_ok_and(|s| s.idle());
    let control = if let Ok(mut gate) = app.state::<Dictation>().0.lock() {
        if idle && gate.active.is_none() {
            gate.hold = event == "dictate-hold";
            gate.pressed = Some(Gesture::at_press(
                gate.pressed.take(),
                shortcut::insertion(app),
                selection::Target::capture,
            ));
            Action::Forward
        } else if pressed && gate.blocked() {
            Action::Reveal
        } else {
            gate.stop(event)
        }
    } else {
        Action::Reveal
    };
    let action = match control {
        Action::Forward => event,
        Action::Cancel => {
            if let Ok(mut s) = studio.lock() {
                s.clear_cancelled();
            }
            super::clear(app);
            "dictation-cancel"
        }
        Action::Stop(session) => {
            // A hidden webview may be suspended. Close the stream before asking it to transcribe.
            if !studio.lock().is_ok_and(|mut s| s.stop_input(&session)) {
                return Ok(());
            }
            indicator::frame(app, "finishing", &[], "", false);
            tray::status(app, tray::Status::Finishing);
            "dictation-stop"
        }
        Action::Reveal => {
            tray::reveal(app);
            return Ok(());
        }
    };
    app.emit_to("main", "menu-command", action)
}
