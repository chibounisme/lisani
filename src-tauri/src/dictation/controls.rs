use super::{Consent, Dictation, Gate, Insertion, UNAVAILABLE};
use crate::{indicator, selection, shortcut, studio, tray};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter, Manager};

pub(super) struct Gesture<T> {
    pub(super) expires_at: Instant,
    pub(super) field: Option<T>,
    pub(super) anchor: indicator::Anchor,
    pub(super) consent: Consent,
}

impl<T> Gesture<T> {
    pub(super) fn at_press(
        previous: Option<Self>,
        consent: Consent,
        capture: impl FnOnce() -> Option<T>,
    ) -> Self {
        let now = Instant::now();
        // A second press during startup may mean stop. It must never redirect the first take.
        let unique = previous.is_none_or(|g| g.expires_at <= now);
        let field = if consent.insertion != Insertion::Off && unique {
            capture()
        } else {
            None
        };
        Self {
            expires_at: now + Duration::from_secs(4),
            field,
            anchor: indicator::Anchor::default(),
            consent,
        }
    }

    fn with_anchor(
        mut self,
        locate: impl FnOnce() -> indicator::Anchor,
        focused: impl FnOnce(&T) -> bool,
    ) -> Self {
        // Window geometry can take several AX round trips. Never adopt a later focus.
        self.anchor = locate();
        self.field = self.field.filter(focused);
        self
    }

    pub(super) fn take(
        pending: &mut Option<Self>,
        current: Option<Consent>,
    ) -> Result<Self, &'static str> {
        let mut fresh = pending
            .take()
            .filter(|g| Instant::now() < g.expires_at)
            .ok_or(UNAVAILABLE)?;
        fresh.restrict(current.ok_or(UNAVAILABLE)?);
        Ok(fresh)
    }

    fn restrict(&mut self, current: Consent) {
        self.consent.restrict(current);
        if self.consent.insertion == Insertion::Off {
            self.field = None;
        }
    }
}

pub(super) enum Action {
    Ignore,
    Forward,
    Cancel,
    Stop(studio::Session),
    Reveal,
}

impl Gate {
    pub(super) fn can_review(&self, current: Option<Consent>) -> bool {
        self.active.as_ref().is_some_and(|run| run.consent.review)
            && current.is_some_and(|c| c.review)
    }

    pub(super) fn restrict(&mut self, current: Option<Consent>) {
        if let Some(consent) = current {
            if let Some(gesture) = self.pressed.as_mut() {
                gesture.restrict(consent);
            }
        } else {
            self.pressed = None;
        }
        if let Some(run) = &mut self.active {
            run.consent.restrict(current.unwrap_or_default());
            if run.consent.insertion != Insertion::Live {
                run.stop_preview();
            }
        }
    }

    pub(super) fn press(&mut self, event: &str, idle: bool, current: Option<Consent>) -> Action {
        if self.active.is_some() {
            return self.stop(event);
        }
        let Some(consent) = current else {
            return Action::Ignore;
        };
        if !idle {
            return if self.pressed.is_none() {
                Action::Reveal
            } else {
                self.stop(event)
            };
        }
        self.end_rollback();
        self.hold = event == "dictate-hold";
        let gesture = Gesture::at_press(self.pressed.take(), consent, || {
            if cfg!(any(test, feature = "smoke")) {
                None
            } else {
                selection::Target::capture()
            }
        });
        self.pressed =
            Some(gesture.with_anchor(indicator::Anchor::capture, selection::Target::focused));
        Action::Forward
    }

    pub(super) fn decline(&mut self) -> bool {
        self.active.is_none() && self.pressed.take().is_some()
    }

    pub(super) fn stop(&mut self, event: &str) -> Action {
        if event == "dictate-hold" || (event == "dictation-release" && !self.hold) {
            return Action::Forward;
        }
        self.pressed = None;
        let Some(run) = self.active.as_mut() else {
            return Action::Forward;
        };
        run.stop_preview();
        if !run.started || event == "dictation-cancel" {
            run.session.cancel();
            return Action::Cancel;
        }
        Action::Stop(run.session.clone())
    }
}

pub(crate) fn configured(app: &AppHandle, current: Option<Consent>) {
    if !current.is_some_and(|c| c.review)
        && let Ok(mut studio) = app.state::<studio::SharedStudio>().lock()
    {
        studio.clear_review();
    }
    let idle = app.state::<Dictation>().0.lock().is_ok_and(|mut gate| {
        gate.restrict(current);
        gate.active.is_none()
    });
    if idle {
        tray::status(app, tray::Status::Idle);
    }
}

pub fn trigger(app: &AppHandle, event: &str) -> tauri::Result<()> {
    let studio = app.state::<studio::SharedStudio>();
    let pressed = matches!(event, "dictate" | "dictate-hold");
    let idle = pressed && studio.lock().is_ok_and(|s| s.idle());
    let control = if let Ok(mut gate) = app.state::<Dictation>().0.lock() {
        if pressed {
            gate.press(event, idle, shortcut::consent(app))
        } else {
            gate.stop(event)
        }
    } else {
        Action::Reveal
    };
    let action = match control {
        Action::Ignore => return Ok(()),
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
            indicator::frame(app, "finishing", &[], false, Insertion::Off);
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

#[test]
fn looking_up_the_window_cannot_redirect_the_original_caret() {
    use std::cell::Cell;
    let consent = Consent {
        insertion: Insertion::Live,
        review: false,
    };
    let original = Some((11, "message", 7));
    for (first, later) in [
        (original, original),
        (original, Some((12, "message", 7))),
        (original, Some((11, "subject", 7))),
        (original, Some((11, "message", 8))),
        (original, None),
        (None, original),
    ] {
        let focus = Cell::new(first);
        let gesture = Gesture::at_press(None, consent, || focus.get()).with_anchor(
            || {
                focus.set(later);
                indicator::Anchor::default()
            },
            |saved| focus.get() == Some(*saved),
        );
        focus.set(original);
        let ready = Gesture::take(&mut Some(gesture), Some(consent)).unwrap();
        assert_eq!(ready.field, if first == later { first } else { None });
    }
}
