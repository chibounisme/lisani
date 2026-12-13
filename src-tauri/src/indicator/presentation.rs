use super::{Anchor, Appearance, Display, LABEL, Signal, UNAVAILABLE, window};
use crate::{dictation, studio};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Manager, WindowEvent};
use tokio::{
    sync::watch,
    time::{timeout, timeout_at},
};

fn lost(app: &AppHandle, id: u64, owner: &studio::Session) -> bool {
    let shown = app.state::<Display>().0.lock().is_ok_and(|mut s| s.end(id));
    if shown {
        dictation::indicator_lost(app, owner, true);
    }
    shown
}

async fn ready(frames: &mut watch::Receiver<Signal>, deadline: Instant) -> bool {
    while let Ok(Ok(())) = timeout_at(deadline.into(), frames.changed()).await {
        if *frames.borrow_and_update() == Signal::Frame {
            return Instant::now() < deadline;
        }
    }
    false
}

async fn unresponsive(mut frames: watch::Receiver<Signal>, grace: Duration) -> bool {
    // The bar polls even during silence. Give a suspended renderer a fresh interval on wake.
    let mut checking = false;
    loop {
        let wait = if checking {
            grace
        } else {
            Duration::from_secs(4)
        };
        match timeout(wait, frames.changed()).await {
            Ok(Ok(())) => checking = *frames.borrow_and_update() == Signal::Check,
            Ok(Err(_)) => return false,
            Err(_) if checking => return true,
            Err(_) => checking = true,
        }
    }
}

pub(crate) async fn show(
    app: &AppHandle,
    appearance: Appearance,
    anchor: Anchor,
    owner: &studio::Session,
    deadline: Instant,
) -> Result<(), &'static str> {
    let display = app.state::<Display>();
    let (id, mut frames) = {
        let mut session = display.0.lock().map_err(|_| UNAVAILABLE)?;
        owner.check()?;
        let pending = session.begin(appearance)?;
        session.anchor = anchor;
        pending
    };
    let view = match window::build(app) {
        Ok(view) => view,
        Err(error) => {
            display.0.lock().map_err(|_| UNAVAILABLE)?.end(id);
            return Err(error);
        }
    };
    let handle = app.clone();
    let recording = owner.clone();
    view.on_window_event(move |event| {
        if matches!(event, WindowEvent::Destroyed) {
            lost(&handle, id, &recording);
        }
    });
    if !ready(&mut frames, deadline).await || !display.active(id) || owner.check().is_err() {
        display.0.lock().map_err(|_| UNAVAILABLE)?.end(id);
        let _ = view.destroy();
        return Err(UNAVAILABLE);
    }
    let recording = owner.clone();
    tauri::async_runtime::spawn(async move {
        if unresponsive(frames, Duration::from_secs(1)).await
            && lost(view.app_handle(), id, &recording)
        {
            let _ = view.destroy();
        }
    });
    Ok(())
}

pub(crate) fn hide(app: &AppHandle) {
    let view = app.get_webview_window(LABEL);
    if let Ok(mut session) = app.state::<Display>().0.lock() {
        let id = session.id;
        session.end(id);
    }
    if let Some(view) = view {
        let _ = view.hide();
        let _ = view.destroy();
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::indicator::Session;
    use tauri::async_runtime::block_on;

    #[test]
    fn a_frame_request_cannot_authorize_capture_before_placement() {
        let mut session = Session::default();
        let (id, mut frames) = session.begin(Default::default()).unwrap();
        session.signal(Signal::Frame);
        assert!(!frames.has_changed().unwrap());
        session.presented(id, false);
        let deadline = Instant::now() + Duration::from_secs(1);
        assert!(!block_on(ready(&mut frames, deadline)));
        assert!(!session.end(id));
        let (id, mut waiting) = session.begin(Default::default()).unwrap();
        assert!(!session.end(id));
        session.presented(id, true);
        assert!(!block_on(ready(&mut waiting, deadline)));
    }

    #[test]
    fn a_missing_or_late_first_frame_cannot_start_the_microphone() {
        let mut session = Session::default();
        let (id, mut frames) = session.begin(Default::default()).unwrap();
        let deadline = Instant::now();
        assert!(!block_on(ready(&mut frames, deadline)));
        session.presented(id, true);
        assert!(!block_on(ready(&mut frames, deadline)));
    }

    #[test]
    fn an_unanswered_renderer_check_aborts_but_hide_and_recovery_do_not() {
        for signal in [None, Some(Signal::Frame), Some(Signal::Check)] {
            let mut session = Session::default();
            let (id, mut frames) = session.begin(Default::default()).unwrap();
            session.presented(id, true);
            let deadline = Instant::now() + Duration::from_secs(1);
            assert!(block_on(ready(&mut frames, deadline)));
            session.signal(Signal::Check);
            if let Some(signal) = signal {
                session.signal(signal);
            }
            if signal != Some(Signal::Check) {
                session.end(id);
            }
            assert_eq!(
                block_on(unresponsive(frames, Duration::ZERO)),
                signal == Some(Signal::Check)
            );
            assert_eq!(session.end(id), signal == Some(Signal::Check));
            assert!(!session.end(id));
        }
    }
}
