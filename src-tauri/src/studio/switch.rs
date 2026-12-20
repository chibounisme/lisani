use super::{SharedStudio, Studio, lock};
use crate::capture::{Meter, Recording};
use std::sync::Arc;
use tauri::State;

const ENDED: &str = "This recording has ended.";
const BUSY: &str = "A microphone change is in progress.";
const FAILED: &str = "Couldn’t connect to that microphone.";

fn check(studio: &Studio, id: u32) -> Result<&Recording, &'static str> {
    studio.session.check()?;
    studio
        .recording
        .as_ref()
        .filter(|_| studio.pending.is_none() && studio.recording_id == id)
        .ok_or(ENDED)
}

fn available(studio: &Studio, id: u32) -> Result<(), &'static str> {
    // A live input change starts a fresh take with its own clock and watchdog.
    if !check(studio, id)?.can_switch() || studio.watchdog.is_some() {
        return Err("Choose another microphone on your next turn.");
    }
    if studio.candidate.is_some() {
        return Err(BUSY);
    }
    Ok(())
}

// Like the initial stream, the trial stream must be owned by Studio before releasing the lock.
// Stop, discard and reload can then close both devices while the new one is warming up.
fn probe(studio: &mut Studio, id: u32, candidate: Recording) -> Result<Arc<Meter>, &'static str> {
    available(studio, id)?;
    let meter = candidate.probe()?;
    studio.candidate = Some(candidate);
    Ok(meter)
}

fn accept(
    studio: &mut Studio,
    id: u32,
    ready: Result<(), &'static str>,
) -> Result<String, &'static str> {
    check(studio, id)?;
    let candidate = studio.candidate.take().ok_or(ENDED)?;
    ready?;
    let next = id.checked_add(1).ok_or(FAILED)?;
    let active = studio.recording.as_mut().ok_or(ENDED)?;
    active.replace_input(candidate)?;
    studio.recording_id = next;
    Ok(active.device_name.clone())
}

#[tauri::command]
pub async fn switch_microphone<R: tauri::Runtime>(
    app: tauri::AppHandle<R>,
    state: State<'_, SharedStudio>,
    recording_id: u32,
    device_id: Option<String>,
) -> Result<String, &'static str> {
    available(&*lock(&state)?, recording_id)?;
    let prepared = tauri::async_runtime::spawn_blocking(move || {
        Recording::prepare(device_id, false, || {
            use tauri::Manager;
            available(&*lock(&app.state::<SharedStudio>())?, recording_id)
        })
    })
    .await
    .map_err(|_| FAILED)??;
    let meter = probe(&mut *lock(&state)?, recording_id, prepared)?;
    let ready = tauri::async_runtime::spawn_blocking(move || meter.wait_for_audio())
        .await
        .unwrap_or(Err(FAILED));
    accept(&mut *lock(&state)?, recording_id, ready)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::audio::RATE;

    fn clip(value: f32) -> Recording {
        Recording::synthetic(&vec![value; RATE / 8]).unwrap()
    }

    fn active() -> Studio {
        let mut studio = Studio::default();
        studio.begin().unwrap();
        studio.prepare_capture().unwrap();
        studio.recording = Some(clip(0.2));
        studio.pending = None;
        studio
    }

    #[test]
    fn switching_preserves_short_parts_in_order_and_expires_old_ids() {
        let mut studio = active();
        for (id, value) in [(1, 0.4), (2, 0.6)] {
            let meter = probe(&mut studio, id, clip(value)).unwrap();
            assert!(probe(&mut studio, id, clip(0.8)).is_err());
            assert!(accept(&mut studio, id, meter.wait_for_audio()).is_ok());
            assert!(check(&studio, id).is_err());
        }
        let take = studio.end_capture().unwrap().finish().unwrap();
        assert_eq!(
            take.samples,
            [
                vec![0.2; RATE / 8],
                vec![0.4; RATE / 8],
                vec![0.6; RATE / 8]
            ]
            .concat()
        );
        assert!(!take.interrupted);
    }

    #[test]
    fn failed_switch_leaves_original_live_and_ready_for_another_choice() {
        let mut studio = active();
        let old = check(&studio, 1).unwrap().meter.clone();
        probe(&mut studio, 1, clip(0.4)).unwrap();
        assert_eq!(accept(&mut studio, 1, Err(FAILED)), Err(FAILED));
        assert!(Arc::ptr_eq(&check(&studio, 1).unwrap().meter, &old));
        assert!(available(&studio, 1).is_ok());
        assert!(probe(&mut studio, 0, clip(0.4)).is_err());
    }

    #[test]
    fn stop_or_reload_during_switch_also_closes_the_new_source() {
        for reload in [false, true] {
            let mut studio = active();
            let meter = probe(&mut studio, 1, clip(0.4)).unwrap();
            if reload {
                studio.clear();
                studio.begin().unwrap();
            } else {
                studio.end_capture().unwrap();
            }
            assert!(studio.candidate.is_none());
            assert!(accept(&mut studio, 1, meter.wait_for_audio()).is_err());
            studio.prepare_capture().unwrap();
            studio.recording = Some(clip(0.8));
            studio.pending = None;
            probe(&mut studio, 2, clip(0.6)).unwrap();
            assert!(accept(&mut studio, 1, Ok(())).is_err());
            assert!(accept(&mut studio, 2, Ok(())).is_ok());
        }
    }
}
