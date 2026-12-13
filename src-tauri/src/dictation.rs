use crate::{delivery, indicator, selection, shortcut, speech, studio, tray};
use serde::Serialize;
use std::{
    sync::Mutex,
    time::{Duration, Instant},
};
use tauri::{AppHandle, Manager, State};

mod controls;
pub use controls::trigger;

const CLOSED: &str = "Dictation has ended.";
const UNAVAILABLE: &str = "Open Lisani to start dictation again.";

#[derive(Default)]
struct Gate {
    pressed: Option<Gesture<selection::Target>>,
    active: Option<Run>,
    hold: bool,
}

struct Run {
    session: studio::Session,
    target: Option<selection::Target>,
    started: bool,
    finishing: bool,
    external: bool,
}

#[derive(Default)]
pub struct Dictation(Mutex<Gate>);

struct Gesture<T> {
    expires_at: Instant,
    field: Option<T>,
    anchor: indicator::Anchor,
}

impl<T> Gesture<T> {
    fn at_press(previous: Option<Self>, insert: bool, capture: impl FnOnce() -> Option<T>) -> Self {
        let now = Instant::now();
        // A second press during startup may mean stop. It must never redirect the first take.
        let unique = previous.is_none_or(|g| g.expires_at <= now);
        let anchor = indicator::Anchor::capture();
        let field = if insert && unique { capture() } else { None };
        Self {
            expires_at: now + Duration::from_secs(4),
            field,
            anchor,
        }
    }

    fn take(pending: &mut Option<Self>, external: bool) -> Result<Option<Self>, &'static str> {
        let gesture = pending.take();
        if !external {
            return Ok(None);
        }
        let fresh = gesture
            .filter(|g| Instant::now() < g.expires_at)
            .ok_or(UNAVAILABLE)?;
        Ok(Some(fresh))
    }
}

pub fn clear(app: &AppHandle) {
    if let Ok(mut gate) = app.state::<Dictation>().0.lock() {
        gate.pressed = None;
        if gate.active.take().is_none() {
            return;
        }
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
        let target = gesture
            .and_then(|g| g.field)
            .filter(|_| insert && shortcut::insertion(&app));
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
    indicator::frame(&app, &phase, &levels, &words, clipping);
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
    rex: bool,
}

#[tauri::command]
pub async fn transcribe_dictation(app: AppHandle, id: u32) -> Result<ResultText, &'static str> {
    let (session, target) = {
        let holder = app.state::<Dictation>();
        let mut gate = holder.0.lock().map_err(|_| CLOSED)?;
        let run = gate
            .active
            .as_mut()
            .filter(|r| !r.finishing)
            .ok_or(CLOSED)?;
        run.finishing = true;
        (run.session.clone(), run.target.take())
    };
    session.check()?;
    let delivery = delivery::delivery(app.state(), id).await?;
    let mut segments = vec![];
    let rex = target.as_ref().is_some_and(selection::Target::in_rex);
    let mut inserted = false;
    if delivery.signal == delivery::Signal::Usable {
        segments = speech::transcribe(app.clone(), id).await?;
        session.check()?;
        if let Some(target) = target {
            let text = segments
                .iter()
                .map(|s| s.text.as_str())
                .collect::<Vec<_>>()
                .join(" ");
            let attempt = session.clone();
            inserted = tauri::async_runtime::spawn_blocking(move || {
                attempt.check().is_ok() && target.insert(&text, || attempt.check().is_ok())
            })
            .await
            .unwrap_or(false);
        }
    }
    session.check()?;
    Ok(ResultText {
        delivery,
        segments,
        inserted,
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
