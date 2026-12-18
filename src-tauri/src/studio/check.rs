use super::{BUSY, SharedStudio, Studio, lock};
use crate::capture;
use std::sync::{Arc, Weak};
use tauri::State;

const CANCELLED: &str = "Microphone check cancelled.";

fn begin(studio: &mut Studio, id: String) -> Result<Weak<str>, &'static str> {
    if studio.capturing() || studio.installing || studio.conversation.is_some() {
        return Err(BUSY);
    }
    if id.is_empty() || id.len() > 64 {
        return Err(CANCELLED);
    }
    // Only Studio owns a strong reference. Changing inputs or reloading ends the probe.
    let check = Arc::from(id);
    let token = Arc::downgrade(&check);
    studio.input_check = Some(check);
    Ok(token)
}

fn cancel(studio: &mut Studio, id: &str) {
    if studio.input_check.as_deref() == Some(id) {
        studio.input_check = None;
    }
}

#[tauri::command]
pub fn cancel_microphone_check(
    state: State<'_, SharedStudio>,
    check_id: String,
) -> Result<(), &'static str> {
    cancel(&mut *lock(&state)?, &check_id);
    Ok(())
}

#[tauri::command]
pub async fn verify_microphone_input(
    state: State<'_, SharedStudio>,
    device_id: Option<String>,
    check_id: String,
) -> Result<String, &'static str> {
    let token = begin(&mut *lock(&state)?, check_id)?;
    let worker = token.clone();
    let result = tauri::async_runtime::spawn_blocking(move || {
        capture::verify_input(device_id.as_deref(), || worker.strong_count() != 0)
    })
    .await;
    let mut studio = lock(&state)?;
    if token.strong_count() == 0 {
        return Err(CANCELLED);
    }
    studio.input_check = None;
    result.map_err(|_| "Couldn’t check the microphone.")?
}

#[test]
fn a_cancel_or_reload_only_stops_the_matching_input_check() {
    let mut studio = Studio::default();
    assert!(begin(&mut studio, String::new()).is_err());
    let previous = begin(&mut studio, "first".into()).unwrap();
    let next = begin(&mut studio, "second".into()).unwrap();
    cancel(&mut studio, "first");
    assert_eq!(previous.strong_count(), 0);
    assert_eq!(next.strong_count(), 1);
    assert!(!studio.capturing());
    cancel(&mut studio, "second");
    assert_eq!(next.strong_count(), 0);
    let current = begin(&mut studio, "third".into()).unwrap();
    studio.clear();
    assert_eq!(current.strong_count(), 0);
    studio.begin().unwrap();
    studio.prepare_capture().unwrap();
    assert!(begin(&mut studio, "busy".into()).is_err());
}
