use crate::{delivery, indicator, selection, shortcut, speech, studio, tray};
use serde::Serialize;
use shortcut::{Consent, Insertion};
use std::sync::Mutex;
use tauri::{AppHandle, Manager, State};

mod controls;
mod output;
use controls::Gesture;
pub(crate) use controls::configured;
pub use controls::trigger;
pub(crate) use output::{preview, preview_failed};

const CLOSED: &str = "Dictation has ended.";
const UNAVAILABLE: &str = "Open Lisani to start dictation again.";

#[derive(Default)]
struct Gate {
    pressed: Option<Gesture<selection::Target>>,
    active: Option<Run>,
    hold: bool,
    rollback: Option<studio::Session>,
}

struct Run {
    session: studio::Session,
    target: Option<output::Writer>,
    started: bool,
    finishing: bool,
    consent: Consent,
}

#[derive(Default)]
pub struct Dictation(Mutex<Gate>);

pub fn clear(app: &AppHandle) {
    if let Ok(mut gate) = app.state::<Dictation>().0.lock() {
        gate.pressed = None;
        let Some(run) = gate.active.take() else {
            return;
        };
        gate.cancel_output(run);
    }
    indicator::hide(app);
    tray::status(app, tray::Status::Idle);
}

#[tauri::command]
pub fn dictation_access(prompt: bool) -> bool {
    !cfg!(feature = "smoke") && selection::access(prompt)
}

#[tauri::command]
pub async fn prepare_dictation(
    app: AppHandle,
    insert: bool,
    live: Option<bool>,
    appearance: indicator::Appearance,
) -> Result<(), &'static str> {
    let controller = app.state::<Dictation>();
    let (session, anchor, deadline) = {
        let holder = app.state::<studio::SharedStudio>();
        let mut studio = studio::lock(&holder)?;
        if !studio.in_practice {
            return Err(CLOSED);
        }
        let session = studio.session.clone();
        let mut gate = controller.0.lock().map_err(|_| CLOSED)?;
        if gate.active.is_some() {
            return Err(UNAVAILABLE);
        }
        session.check()?;
        let gesture = Gesture::take(&mut gate.pressed, shortcut::consent(&app))?;
        studio.capture_before = Some(gesture.expires_at);
        gate.end_rollback();
        let mode = gesture
            .consent
            .insertion
            .min(Insertion::requested(insert, live));
        let target = gesture.field.and_then(|field| {
            output::Writer::new(field, mode, studio::input::dictation_ids(&studio)?)
        });
        gate.active = Some(Run {
            session: session.clone(),
            target,
            started: false,
            finishing: false,
            consent: Consent {
                insertion: mode,
                ..gesture.consent
            },
        });
        (session, gesture.anchor, gesture.expires_at)
    };
    tray::status(&app, tray::Status::Starting);
    if let Err(error) = indicator::show(&app, appearance, anchor, &session, deadline).await {
        indicator_lost(&app, &session, false);
        return Err(error);
    }
    session.check().map_err(|_| CLOSED)
}

pub(crate) fn indicator_lost(app: &AppHandle, owner: &studio::Session, notify: bool) {
    use tauri::Emitter;
    {
        let holder = app.state::<studio::SharedStudio>();
        let controller = app.state::<Dictation>();
        let (Ok(mut studio), Ok(mut gate)) = (studio::lock(&holder), controller.0.lock()) else {
            return;
        };
        // Starting another session revokes the previous owner under the studio lock.
        if owner.check().is_err() {
            return;
        }
        let Some(run) = gate.active.take() else {
            return;
        };
        owner.cancel();
        studio.clear_cancelled();
        gate.cancel_output(run);
    }
    tray::status(app, tray::Status::Idle);
    if notify {
        let _ = app.emit_to("main", "menu-command", "dictation-interrupted");
    }
}

#[tauri::command]
pub fn dictation_frame(
    app: AppHandle,
    controller: State<'_, Dictation>,
    phase: String,
    levels: Vec<f32>,
    clipping: bool,
) -> Result<(), &'static str> {
    if levels.len() > crate::capture::BANDS
        || levels.iter().any(|v| !(0.0..=1.).contains(v))
        || !matches!(phase.as_str(), "opening" | "recording" | "finishing")
    {
        return Err("Invalid input display.");
    }
    let mut gate = controller.0.lock().map_err(|_| CLOSED)?;
    let run = gate.active.as_mut().ok_or(CLOSED)?;
    run.session.check()?;
    let started = !run.started && phase == "recording";
    run.started |= started;
    if phase == "finishing" {
        run.stop_preview();
    }
    let writing = run
        .target
        .as_ref()
        .map_or(Insertion::Off, output::Writer::mode)
        .min(run.consent.insertion);
    indicator::frame(&app, &phase, &levels, clipping, writing);
    drop(gate);
    if started {
        tray::status(&app, tray::Status::Recording);
    } else if phase == "finishing" {
        tray::status(&app, tray::Status::Finishing);
    }
    Ok(())
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ResultText {
    delivery: delivery::Delivery,
    segments: Vec<speech::Segment>,
    transcription_failed: bool,
    inserted: bool,
    partial: bool,
    rex: bool,
}

#[tauri::command]
pub async fn transcribe_dictation(app: AppHandle, id: u32) -> Result<ResultText, &'static str> {
    let (session, rex) = {
        let holder = app.state::<Dictation>();
        let mut gate = holder.0.lock().map_err(|_| CLOSED)?;
        let run = gate
            .active
            .as_mut()
            .filter(|r| !r.finishing)
            .ok_or(CLOSED)?;
        run.finishing = true;
        run.stop_preview();
        (
            run.session.clone(),
            run.target.as_ref().is_some_and(|t| t.rex),
        )
    };
    session.check()?;
    let delivery = delivery::delivery(app.state(), id).await?;
    let decoded = if delivery.signal == delivery::Signal::Usable {
        speech::transcribe(app.clone(), id).await
    } else {
        Ok(Vec::new())
    };
    // A failed decode must finish with no new words. Cancelling would erase a verified draft.
    let transcription_failed = decoded.is_err();
    let segments = decoded.unwrap_or_default();
    let outcome = output::finish(&app, &session, id, &segments).await?;
    session.check()?;
    if outcome.inserted && !outcome.partial {
        let holder = app.state::<studio::SharedStudio>();
        let mut studio = studio::lock(&holder)?;
        let controller = app.state::<Dictation>();
        let gate = controller.0.lock().map_err(|_| CLOSED)?;
        session.check()?;
        if gate.can_review(shortcut::consent(&app)) {
            studio.allow_dictation_review(id);
        }
    }
    Ok(ResultText {
        delivery,
        segments,
        transcription_failed,
        inserted: outcome.inserted,
        partial: outcome.partial,
        rex,
    })
}

#[tauri::command]
pub fn decline_dictation(app: AppHandle) {
    let pending = app
        .state::<Dictation>()
        .0
        .lock()
        .is_ok_and(|mut gate| gate.decline());
    if pending {
        tray::reveal(&app);
    }
}

#[tauri::command]
pub fn dismiss_indicator(app: AppHandle, reveal: bool) {
    clear(&app);
    if reveal {
        tray::reveal(&app);
    }
}

#[cfg(test)]
mod tests;
