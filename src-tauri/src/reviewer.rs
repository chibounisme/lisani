mod billing;
mod media;
mod prompt;
mod report;
mod request;
#[cfg(test)]
mod tests;
mod video;
mod wire;

use crate::{history::archive, openai};
use request::Request;
use serde_json::Value;
use std::{
    collections::{HashMap, VecDeque},
    sync::Mutex,
    time::Duration,
};
use tauri::{AppHandle, Manager, State};
use tokio::sync::oneshot;

const AUTH: &str = "review_auth";
const STALE: &str = "review_stale";
const MEDIA: &str = "review_media";
const LIMIT: &str = "review_limit";
const UNSUPPORTED: &str = "review_unsupported";
const QUOTA: &str = "review_quota";
const REJECTED: &str = "OpenAI rejected the key. Check your key in Settings.";
const INVALID: &str = "This call is unavailable for that review.";
const CANCELLED: &str = "Review cancelled.";
const FAILED: &str = "OpenAI couldn’t complete this review. Check usage before retrying.";
const UNUSABLE: &str = "OpenAI didn’t return a usable review.";

#[derive(Default)]
pub struct Reviews(Mutex<Jobs>);

#[derive(Default)]
struct Jobs {
    active: HashMap<String, (String, oneshot::Sender<()>)>,
    retired: VecDeque<String>,
}

impl Jobs {
    fn start(&mut self, id: &str, call: &str) -> Result<oneshot::Receiver<()>, &'static str> {
        if self.active.contains_key(id)
            || self.active.values().any(|(owner, _)| owner == call)
            || self.retired.iter().any(|seen| seen == id)
        {
            return Err(CANCELLED);
        }
        let (cancel, wait) = oneshot::channel();
        self.active.insert(id.to_owned(), (call.to_owned(), cancel));
        Ok(wait)
    }

    fn finish(&mut self, id: String) {
        self.active.remove(&id);
        // A cancellation may be dispatched before the asynchronous command starts.
        if !self.retired.contains(&id) {
            self.retired.push_back(id);
            if self.retired.len() > 128 {
                self.retired.pop_front();
            }
        }
    }
}

pub fn reset(app: &AppHandle) {
    if let Some(reviews) = app.try_state::<Reviews>()
        && let Ok(mut jobs) = reviews.0.lock()
    {
        let ids: Vec<_> = jobs.active.keys().cloned().collect();
        for id in ids {
            jobs.finish(id);
        }
    }
}

#[tauri::command]
pub fn cancel_review(state: State<'_, Reviews>, job_id: String) -> Result<(), &'static str> {
    if !request::valid_id(&job_id) {
        return Err(INVALID);
    }
    state.0.lock().map_err(|_| FAILED)?.finish(job_id);
    Ok(())
}

#[tauri::command]
pub async fn review_call(
    app: AppHandle,
    state: State<'_, Reviews>,
    request: Request,
) -> Result<Value, &'static str> {
    request.validate().map_err(|_| STALE)?;
    let mut request = request;
    let revision = request.revision;
    let cancelled = state
        .0
        .lock()
        .map_err(|_| FAILED)?
        .start(&request.job_id, &request.call_id)?;
    let deleted = archive::deleted(&request.call_id, request.video);
    let review = async {
        openai::check_conversation_key(&app, revision).map_err(|_| AUTH)?;
        let meta = archive::archive_open(app.clone(), request.call_id.clone())
            .await
            .map_err(|_| STALE)?;
        request.check_archive(&meta).map_err(|_| STALE)?;
        request.index_captions(&meta);
        let coverage = request.protect_media(&meta)?;
        let result = wire::review(&app, &mut request, &coverage, &meta).await?;
        request.recheck(&app, &meta).await?;
        Ok(result)
    };
    let revoked = async {
        let mut interval = tokio::time::interval(Duration::from_millis(100));
        loop {
            interval.tick().await;
            if openai::check_conversation_key(&app, revision).is_err() {
                return;
            }
        }
    };
    let result = tokio::select! {
        biased;
        _ = cancelled => Err(CANCELLED),
        _ = deleted => Err(STALE),
        _ = revoked => Err(AUTH),
        result = tokio::time::timeout(Duration::from_secs(300), review) => result.unwrap_or(Err(FAILED)),
    };
    state.0.lock().map_err(|_| FAILED)?.finish(request.job_id);
    result
}
