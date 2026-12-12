use crate::{delivery, indicator, selection, shortcut, speech, studio, tray};
use serde::Serialize;
use std::{
    sync::Mutex,
    time::{Duration, Instant},
};
use tauri::{AppHandle, Emitter, Manager, State};

const CLOSED: &str = "Dictation has ended.";
const UNAVAILABLE: &str = "Open Lisani to start dictation again.";

#[derive(Default)]
struct Gate {
    pressed: Option<Gesture<selection::Target>>,
    active: Option<Run>,
    hold: bool,
}

impl Gate {
    fn stop(&mut self, event: &str) -> bool {
        if event == "dictation-release" && !self.hold {
            return false;
        }
        self.pressed = None;
        if let Some(run) = &self.active
            && run.external
            && (!run.started || event == "dictation-cancel")
        {
            run.session.cancel();
            return true;
        }
        false
    }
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
    pressed: Instant,
    field: Option<T>,
}

impl<T> Gesture<T> {
    fn at_press(previous: Option<Self>, insert: bool, capture: impl FnOnce() -> Option<T>) -> Self {
        let pressed = Instant::now();
        // A second press during startup may mean stop. It must never redirect the first take.
        let unique = previous.is_none_or(|g| g.pressed.elapsed() >= Duration::from_secs(4));
        let field = if insert && unique { capture() } else { None };
        Self { pressed, field }
    }

    fn take(pending: &mut Option<Self>, external: bool) -> Result<Option<T>, &'static str> {
        let gesture = pending.take();
        if !external {
            return Ok(None);
        }
        let fresh = gesture
            .filter(|g| g.pressed.elapsed() < Duration::from_secs(4))
            .ok_or(UNAVAILABLE)?;
        Ok(fresh.field)
    }
}

pub fn trigger(app: &AppHandle, event: &str) -> tauri::Result<()> {
    let mut cancelled = false;
    let start = matches!(event, "dictate" | "dictate-hold")
        && app
            .state::<studio::SharedStudio>()
            .lock()
            .is_ok_and(|studio| studio.idle());
    if let Ok(mut gate) = app.state::<Dictation>().0.lock() {
        if start && gate.active.is_none() {
            gate.hold = event == "dictate-hold";
            gate.pressed = Some(Gesture::at_press(
                gate.pressed.take(),
                shortcut::insertion(app),
                selection::Target::capture,
            ));
        } else if event != "dictate-hold" {
            cancelled = gate.stop(event);
        }
    }
    if cancelled && let Ok(mut studio) = app.state::<studio::SharedStudio>().lock() {
        studio.clear_cancelled();
    }
    let action = if cancelled { "dictation-cancel" } else { event };
    app.emit_to("main", "menu-command", action)
}

pub fn clear(app: &AppHandle) {
    if let Ok(mut gate) = app.state::<Dictation>().0.lock() {
        gate.pressed = None;
        if gate.active.take().is_none() {
            return;
        }
    }
    indicator::hide(app);
    tray::recording(app, false);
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
    let session = {
        let holder = app.state::<studio::SharedStudio>();
        let studio = studio::lock(&holder)?;
        if !studio.in_practice {
            return Err(CLOSED);
        }
        studio.session.clone()
    };
    {
        let mut gate = controller.0.lock().map_err(|_| CLOSED)?;
        if gate.active.is_some() {
            return Err(UNAVAILABLE);
        }
        session.check()?;
        let target = Gesture::take(&mut gate.pressed, external)?
            .filter(|_| insert && shortcut::insertion(&app));
        gate.active = Some(Run {
            session: session.clone(),
            target,
            started: false,
            finishing: false,
            external,
        });
    }
    if external {
        if indicator::show(&app, appearance).is_err() {
            // If the indicator can't be shown, keep the stop button in the foreground.
            tray::reveal(&app);
        }
        tray::recording(&app, true);
    }
    if session.check().is_err() {
        indicator::hide(&app);
        tray::recording(&app, false);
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
    run.started |= phase == "recording";
    indicator::frame(&app, &phase, &levels, &words, clipping);
    Ok(())
}

#[derive(Serialize)]
pub struct ResultText {
    delivery: delivery::Delivery,
    segments: Vec<speech::Segment>,
    inserted: bool,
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
    })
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
