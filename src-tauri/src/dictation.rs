use crate::{delivery, indicator, selection, shortcut, speech, studio, tray};
use serde::Serialize;
use shortcut::Insertion;
use std::sync::Mutex;
use tauri::{AppHandle, Manager, State};

mod controls;
mod output;
use controls::Gesture;
pub use controls::trigger;
pub(crate) use output::preview;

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
    external: bool,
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
    selection::access(prompt)
}

#[tauri::command]
pub async fn prepare_dictation(
    app: AppHandle,
    external: bool,
    insert: bool,
    live: Option<bool>,
    appearance: indicator::Appearance,
) -> Result<(), &'static str> {
    let controller = app.state::<Dictation>();
    let (session, anchor) = {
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
        let gesture = Gesture::take(&mut gate.pressed, external)?;
        studio.capture_before = gesture.as_ref().map(|g| g.expires_at);
        let anchor = gesture.as_ref().map(|g| g.anchor).unwrap_or_default();
        gate.end_rollback();
        let target = gesture.and_then(|g| {
            let mode = g
                .insertion
                .min(shortcut::insertion(&app))
                .min(Insertion::requested(insert, live));
            output::Writer::new(g.field?, mode, studio::input::dictation_ids(&studio)?)
        });
        gate.active = Some(Run {
            session: session.clone(),
            target,
            started: false,
            finishing: false,
            external,
        });
        (session, anchor)
    };
    if external {
        if indicator::show(&app, appearance, anchor).is_err() {
            // If the indicator can't be shown, keep the stop button in the foreground.
            tray::reveal(&app);
        }
        tray::status(&app, tray::Status::Starting);
    }
    if session.check().is_err() {
        indicator::hide(&app);
        tray::status(&app, tray::Status::Idle);
        return Err(CLOSED);
    }
    Ok(())
}

#[tauri::command]
pub fn dictation_frame(
    app: AppHandle,
    controller: State<'_, Dictation>,
    phase: String,
    levels: Vec<f32>,
    words: String,
    clipping: bool,
) -> Result<(), &'static str> {
    if levels.len() > 100
        || levels.iter().any(|v| !(0.0..=1.).contains(v))
        || words.len() > 1024
        || !matches!(phase.as_str(), "opening" | "recording" | "finishing")
    {
        return Err("Invalid input display.");
    }
    let mut gate = controller.0.lock().map_err(|_| CLOSED)?;
    let run = gate.active.as_mut().filter(|r| r.external).ok_or(CLOSED)?;
    run.session.check()?;
    let started = !run.started && phase == "recording";
    run.started |= started;
    if phase == "finishing" {
        run.stop_preview();
    }
    let writing = run
        .target
        .as_ref()
        .map_or(Insertion::Off, output::Writer::mode);
    indicator::frame(&app, &phase, &levels, &words, clipping, writing);
    drop(gate);
    if started {
        tray::status(&app, tray::Status::Recording);
    } else if phase == "finishing" {
        tray::status(&app, tray::Status::Finishing);
    }
    Ok(())
}

#[derive(Serialize)]
pub struct ResultText {
    delivery: delivery::Delivery,
    segments: Vec<speech::Segment>,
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
    let mut segments = vec![];
    if delivery.signal == delivery::Signal::Usable {
        segments = speech::transcribe(app.clone(), id).await?;
    }
    let outcome = output::finish(&app, &session, id, &segments).await?;
    session.check()?;
    Ok(ResultText {
        delivery,
        segments,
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
