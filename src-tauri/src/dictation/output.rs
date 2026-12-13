use super::{CLOSED, Dictation, Gate, Insertion, Run};
use crate::{
    selection::{Outcome, Target},
    shortcut,
    speech::{Caption, Segment},
    studio::{self, Session},
};
use std::{
    sync::{Arc, Mutex},
    time::{Duration, Instant},
};
use tauri::{AppHandle, Manager};

pub(super) struct Writer<T = Target> {
    pub rex: bool,
    target: Arc<Mutex<T>>,
    recording: u32,
    take: u32,
    revision: usize,
    latest: usize,
    live: Option<Session>,
    open: Session,
}

impl Writer {
    pub(super) fn mode(&self) -> Insertion {
        let limit = if self.live.is_some() {
            Insertion::Live
        } else {
            Insertion::Final
        };
        match self.target.try_lock() {
            Ok(target) => target.mode().min(limit),
            Err(std::sync::TryLockError::WouldBlock) => limit,
            Err(_) => Insertion::Off,
        }
    }

    pub(super) fn new(target: Target, mode: Insertion, ids: (u32, u32)) -> Option<Self> {
        let mode = mode.min(target.mode());
        (mode != Insertion::Off).then(|| Self {
            rex: target.in_rex(),
            target: Arc::new(Mutex::new(target)),
            recording: ids.0,
            take: ids.1,
            revision: 0,
            latest: 0,
            live: (mode == Insertion::Live).then(Session::default),
            open: Session::default(),
        })
    }
}

impl<T> Writer<T> {
    fn accept(&mut self, id: u32, end: usize) -> Option<Session> {
        let live = self.live.as_ref()?;
        if id != self.recording || end <= self.revision || end < self.latest {
            return None;
        }
        self.latest = end;
        // The gate owns the only long-lived reference. Skip a busy poll instead of queuing writes.
        if Arc::strong_count(&self.target) != 1 {
            return None;
        }
        self.revision = end;
        Some(live.clone())
    }

    fn stop(&mut self) {
        if let Some(live) = self.live.take() {
            live.cancel();
        }
    }

    fn preview_failed(&mut self, id: u32) {
        if self.recording == id {
            self.stop();
        }
    }

    fn cancel(mut self) -> Option<Arc<Mutex<T>>> {
        self.stop();
        self.open.cancel();
        if self.rex || self.revision == 0 {
            return None;
        }
        Some(self.target)
    }
}

impl Run {
    pub(super) fn stop_preview(&mut self) {
        if let Some(writer) = &mut self.target {
            writer.stop();
        }
    }
}

impl Gate {
    pub(super) fn end_rollback(&mut self) {
        if let Some(previous) = self.rollback.take() {
            previous.cancel();
        }
    }

    pub(super) fn cancel_output(&mut self, run: Run) {
        let Some(target) = run.target.and_then(Writer::cancel) else {
            return;
        };
        let permit = Session::default();
        self.rollback = Some(permit.clone());
        let deadline = Instant::now() + Duration::from_secs(2);
        tauri::async_runtime::spawn_blocking(move || {
            // Recheck the exact range after a pending edit releases the field.
            if let Ok(mut target) = target.lock() {
                target.cancel(|| Instant::now() < deadline && permit.check().is_ok())
            }
        });
    }
}

pub(crate) fn preview_failed(app: &AppHandle, id: u32) {
    let controller = app.state::<Dictation>();
    if let Ok(mut gate) = controller.0.lock()
        && let Some(writer) = gate.active.as_mut().and_then(|run| run.target.as_mut())
    {
        writer.preview_failed(id);
    }
}

pub(crate) fn preview(app: &AppHandle, id: u32, caption: &Caption) {
    let controller = app.state::<Dictation>();
    let Ok(mut gate) = controller.0.lock() else {
        return;
    };
    let Some(run) = gate.active.as_mut().filter(|r| r.started && !r.finishing) else {
        return;
    };
    let Some(writer) = run.target.as_mut() else {
        return;
    };
    let Some(live) = writer.accept(id, caption.end) else {
        return;
    };
    let rex = writer.rex;
    let target = writer.target.clone();
    let session = run.session.clone();
    let caption = caption.clone();
    let app = app.clone();
    tauri::async_runtime::spawn_blocking(move || {
        // A newer caption may revise the phrase while Rex verifies the pane.
        let proposed = if rex { caption.settled() } else { None };
        let active = || {
            studio::input::current(&app.state::<studio::SharedStudio>(), id)
                .is_ok_and(|meter| meter.can_write(proposed))
                && session.check().is_ok()
                && live.check().is_ok()
                && shortcut::consent(&app).is_some_and(|c| c.insertion == Insertion::Live)
        };
        if let Ok(mut target) = target.lock()
            && active()
        {
            target.preview(&caption, active);
        }
    });
}

pub(super) async fn finish(
    app: &AppHandle,
    session: &Session,
    id: u32,
    segments: &[Segment],
) -> Result<Outcome, &'static str> {
    let (target, open, recording, expected) = {
        let controller = app.state::<Dictation>();
        let mut gate = controller.0.lock().map_err(|_| CLOSED)?;
        session.check()?;
        let run = gate.active.as_mut().filter(|r| r.finishing).ok_or(CLOSED)?;
        let Some(writer) = run.target.as_mut() else {
            return Ok(Outcome::default());
        };
        (
            writer.target.clone(),
            writer.open.clone(),
            writer.recording,
            writer.take,
        )
    };
    let text = if id == expected {
        segments
            .iter()
            .map(|s| s.text.as_str())
            .collect::<Vec<_>>()
            .join(" ")
    } else {
        String::new()
    };
    let session = session.clone();
    let app = app.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let mut target = target.lock().map_err(|_| CLOSED)?;
        if session.check().is_err() || open.check().is_err() {
            return Err(CLOSED);
        }
        let active = || {
            app.state::<studio::SharedStudio>()
                .lock()
                .is_ok_and(|studio| studio::input::finished(&studio, recording, expected))
                && session.check().is_ok()
                && open.check().is_ok()
                && shortcut::consent(&app).is_some_and(|c| c.insertion != Insertion::Off)
                && app.state::<Dictation>().0.lock().is_ok_and(|gate| {
                    gate.active
                        .as_ref()
                        .is_some_and(|r| r.consent.insertion != Insertion::Off)
                })
        };
        let outcome = target.finish(&text, active);
        drop(target);
        let controller = app.state::<Dictation>();
        let mut gate = controller.0.lock().map_err(|_| CLOSED)?;
        session.check()?;
        open.check()?;
        // Until completion, Cancel can still remove a draft from the verified original field.
        gate.active.as_mut().ok_or(CLOSED)?.target = None;
        Ok(outcome)
    })
    .await
    .map_err(|_| CLOSED)?
}

#[cfg(test)]
mod tests;
