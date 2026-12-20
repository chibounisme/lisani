use super::{SharedStudio, Studio, lock};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Manager, Runtime};

const TIMEOUT: Duration = Duration::from_secs(2);
const LIMIT: Duration = Duration::from_secs(120);

pub(super) struct Watchdog {
    deadline: Instant,
    limit: Instant,
}

impl Watchdog {
    pub(super) fn new(now: Instant) -> Self {
        Self {
            deadline: now + TIMEOUT,
            limit: now + LIMIT,
        }
    }

    pub(super) fn renew(&mut self, now: Instant) -> bool {
        if now >= self.deadline {
            return false;
        }
        self.deadline = (now + TIMEOUT).min(self.limit);
        true
    }
}

// Recording IDs increase across mute, reload and new calls. A stale timer can never
// close a new input, even if it wakes while the next conversation is recording.
fn remaining(studio: &mut Studio, id: u32, now: Instant) -> Option<Duration> {
    if studio.recording_id != id {
        return None;
    }
    let deadline = studio.watchdog.as_ref()?.deadline;
    if now >= deadline {
        studio.end_capture();
        return None;
    }
    Some(deadline - now)
}

pub(super) fn start<R: Runtime>(studio: &mut Studio, app: AppHandle<R>) {
    let id = studio.recording_id;
    studio.watchdog = Some(Watchdog::new(Instant::now()));
    tauri::async_runtime::spawn(async move {
        let mut delay = TIMEOUT;
        loop {
            tokio::time::sleep(delay).await;
            let state = app.state::<SharedStudio>();
            let Ok(mut studio) = lock(&state) else { break };
            let Some(wait) = remaining(&mut studio, id, Instant::now()) else {
                break;
            };
            delay = wait;
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{audio::RATE, capture::Recording};

    fn record(studio: &mut Studio, now: Instant) -> u32 {
        studio.prepare_capture().unwrap();
        let mut recording = Recording::fixture(&vec![0.2; RATE / 5], true).unwrap();
        if cfg!(feature = "smoke") {
            recording.enable_camera().unwrap();
        }
        recording.start().unwrap();
        studio.recording = Some(recording);
        studio.pending = None;
        studio.watchdog = Some(Watchdog::new(now));
        studio.recording_id
    }

    #[test]
    fn missed_polls_release_capture_and_an_old_timer_cannot_stop_another_turn() {
        let mut studio = Studio::default();
        studio.begin().unwrap();
        let now = Instant::now();
        let old = record(&mut studio, now);
        assert_eq!(remaining(&mut studio, old, now), Some(TIMEOUT));
        assert!(!studio.watchdog.as_mut().unwrap().renew(now + TIMEOUT));
        assert!(remaining(&mut studio, old, now + TIMEOUT).is_none());
        assert!(!studio.capturing());
        assert!(studio.watchdog.is_none());
        let next = record(&mut studio, now + TIMEOUT);
        assert!(remaining(&mut studio, old, now + LIMIT).is_none());
        assert!(studio.capturing());
        studio.clear();
        assert!(remaining(&mut studio, next, now + LIMIT).is_none());
    }

    #[test]
    fn regular_polls_cannot_extend_a_take_beyond_two_minutes() {
        let mut studio = Studio::default();
        studio.begin().unwrap();
        let now = Instant::now();
        let id = record(&mut studio, now);
        for seconds in 1..120 {
            let poll = now + Duration::from_secs(seconds);
            assert!(studio.watchdog.as_mut().unwrap().renew(poll));
            assert!(remaining(&mut studio, id, poll).is_some());
        }
        assert!(remaining(&mut studio, id, now + LIMIT).is_none());
        assert!(!studio.capturing());
    }
}
