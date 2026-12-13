use super::{BUSY, Clip, GONE, SharedStudio, Studio, Take, lock};
use std::{
    sync::{Arc, atomic::Ordering},
    time::{Duration, Instant},
};
use tauri::{AppHandle, Emitter, Manager};
use tokio::sync::oneshot;

const LIFETIME: Duration = Duration::from_secs(120);

pub(super) struct Review {
    id: u32,
    clip: Arc<Clip>,
    expires: Instant,
    opened: oneshot::Sender<()>,
}

impl Studio {
    pub(crate) fn allow_dictation_review(&mut self, id: u32) {
        if self.capture_before.is_some() && super::input::finished(self, self.recording_id, id) {
            self.reviewable = Some(id);
        }
    }

    fn keep_review(
        &mut self,
        id: u32,
        expires: Instant,
    ) -> Result<oneshot::Receiver<()>, &'static str> {
        self.session.check()?;
        if self.capturing() || self.installing || self.playback.is_some() {
            return Err(BUSY);
        }
        if !self.in_practice
            || self.reviewable != Some(id)
            || self.next_id != id
            || self.clips.len() != 1
        {
            return Err(GONE);
        }
        let clip = self.clips.remove(&id).ok_or(GONE)?;
        self.clear();
        let (opened, end) = oneshot::channel();
        self.review = Some(Review {
            id,
            clip,
            expires,
            opened,
        });
        Ok(end)
    }

    fn open_review(&mut self, id: u32, now: Instant) -> Result<Arc<Clip>, &'static str> {
        if !self.idle() {
            return Err(BUSY);
        }
        if self
            .review
            .as_ref()
            .is_none_or(|r| r.id != id || now >= r.expires)
        {
            return Err(GONE);
        }
        let review = self.review.take().ok_or(GONE)?;
        self.begin()?;
        self.clips.insert(id, review.clip.clone());
        let _ = review.opened.send(());
        Ok(review.clip)
    }

    fn forget_review(&mut self, id: u32) -> bool {
        if self.review.as_ref().is_none_or(|r| r.id != id) {
            return false;
        }
        self.clear_review();
        true
    }

    pub(crate) fn clear_review(&mut self) {
        self.reviewable = None;
        if let Some(review) = self.review.take() {
            review.clip.cancelled.store(true, Ordering::Release);
        }
    }
}

fn refresh_menu(app: &AppHandle) {
    let handle = app.clone();
    let _ = app.run_on_main_thread(move || {
        let available = handle.state::<SharedStudio>().lock().is_ok_and(|studio| {
            studio
                .review
                .as_ref()
                .is_some_and(|r| Instant::now() < r.expires)
        });
        crate::tray::review_available(&handle, available);
    });
}

async fn expired(
    studio: &SharedStudio,
    id: u32,
    expires: Instant,
    mut end: oneshot::Receiver<()>,
) -> bool {
    // Opening sends a value. Clearing the studio drops the sender and wakes the timer.
    if let Ok(opened) = tokio::time::timeout_at(expires.into(), &mut end).await {
        return opened.is_err();
    }
    if let Ok(mut studio) = studio.lock() {
        studio.forget_review(id);
    }
    // An open just before the deadline might have held the lock when the timer fired.
    end.try_recv().is_err()
}

#[tauri::command]
pub fn keep_dictation_review(app: AppHandle, id: u32) -> Result<(), &'static str> {
    let expires = Instant::now() + LIFETIME;
    let end = lock(&app.state::<SharedStudio>())?.keep_review(id, expires)?;
    refresh_menu(&app);
    tauri::async_runtime::spawn(async move {
        let expired = expired(&app.state::<SharedStudio>(), id, expires, end).await;
        refresh_menu(&app);
        if expired {
            let _ = app.emit_to("main", "dictation-expired", id);
        }
    });
    Ok(())
}

#[tauri::command]
pub fn open_dictation_review(app: AppHandle, id: u32) -> Result<Take, &'static str> {
    let clip = lock(&app.state::<SharedStudio>())?.open_review(id, Instant::now())?;
    Ok(clip.summary(id))
}

#[tauri::command]
pub fn forget_dictation_review(app: AppHandle, id: u32) -> Result<(), &'static str> {
    lock(&app.state::<SharedStudio>())?.forget_review(id);
    Ok(())
}

#[cfg(test)]
mod tests;
