mod coverage;
mod echo;
mod media;
mod records;
#[cfg(test)]
mod tests;
mod trim;

use super::{CORRUPT, History, INVALID, STORAGE, with_history};
pub use media::Chunk;
use rusqlite::{TransactionBehavior, params};
use serde_json::Value;
use std::sync::LazyLock;
use tauri::AppHandle;
use tokio::sync::broadcast;

#[derive(Clone)]
enum Deletion {
    All,
    Calls(Vec<String>),
    Camera(String),
}

static DELETIONS: LazyLock<broadcast::Sender<Deletion>> =
    LazyLock::new(|| broadcast::channel(32).0);

// Register before opening the call so no deletion can slip between the read and the review.
pub(crate) fn deleted(id: &str, camera: bool) -> impl Future<Output = ()> + Send + 'static {
    let mut changes = DELETIONS.subscribe();
    let id = id.to_owned();
    async move {
        loop {
            match changes.recv().await {
                Ok(Deletion::Calls(removed)) if !removed.contains(&id) => {}
                Ok(Deletion::Camera(removed)) if !camera || removed != id => {}
                _ => return,
            }
        }
    }
}

fn valid_id(id: &str) -> bool {
    (1..=96).contains(&id.len())
        && id.bytes().any(|b| b.is_ascii_alphanumeric())
        && id.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-')
        && !crate::openai::contains_credential(id)
}

fn retry(track: &str) -> bool {
    track.strip_prefix("retry-").is_some_and(valid_id)
}

#[tauri::command]
pub async fn archive_create(
    app: AppHandle,
    id: String,
    meta: Value,
    summary: Value,
) -> Result<(), &'static str> {
    with_history(app, move |db| db.create_call(&id, meta, summary)).await
}

#[tauri::command]
pub async fn archive_update(
    app: AppHandle,
    id: String,
    meta: Value,
    summary: Value,
) -> Result<(), &'static str> {
    with_history(app, move |db| db.update_call(&id, meta, summary)).await
}

#[tauri::command]
pub async fn archive_list(app: AppHandle) -> Result<Vec<Value>, &'static str> {
    with_history(app, |db| db.calls()).await
}

#[tauri::command]
pub async fn archive_open(app: AppHandle, id: String) -> Result<Value, &'static str> {
    with_history(app, move |db| db.open_call(&id)).await
}

#[tauri::command]
pub async fn archive_append(
    app: AppHandle,
    id: String,
    chunks: Vec<Chunk>,
) -> Result<(), &'static str> {
    with_history(app, move |db| db.append(&id, chunks)).await
}

#[tauri::command]
pub async fn archive_media(
    app: AppHandle,
    id: String,
    start_ms: u64,
    end_ms: u64,
    track: Option<String>,
    reduce_echo: Option<bool>,
) -> Result<Vec<Chunk>, &'static str> {
    with_history(app, move |db| {
        if reduce_echo == Some(true) && track.as_deref() == Some("you") {
            return db.playback_voice(&id, start_ms, end_ms);
        }
        db.media(&id, start_ms, end_ms, track.as_deref())
    })
    .await
}

#[tauri::command]
pub async fn archive_remove(
    app: AppHandle,
    id: String,
    confirmed: bool,
) -> Result<Vec<String>, &'static str> {
    with_history(app, move |db| db.remove_call(&id, confirmed)).await
}

#[tauri::command]
pub async fn archive_trim(
    app: AppHandle,
    id: String,
    track: String,
    confirmed: bool,
) -> Result<(), &'static str> {
    with_history(app, move |db| db.trim(&id, &track, confirmed)).await
}

#[tauri::command]
pub async fn archive_clear(app: AppHandle, confirmed: bool) -> Result<(), &'static str> {
    with_history(app, move |db| db.clear_calls(confirmed)).await
}

impl History {
    fn remove_call(&mut self, id: &str, confirmed: bool) -> Result<Vec<String>, &'static str> {
        if !confirmed || !valid_id(id) {
            return Err(INVALID);
        }
        let tx = self
            .0
            .transaction_with_behavior(TransactionBehavior::Immediate)
            .map_err(|_| STORAGE)?;
        let mut affected = tx
            .prepare(
                "WITH RECURSIVE family(id) AS (
                SELECT id FROM archive_calls WHERE id=?1
                UNION SELECT c.id FROM archive_calls c JOIN family ON c.parent_id=family.id
            ) SELECT id FROM family",
            )
            .map_err(|_| STORAGE)?;
        let ids = affected
            .query_map([id], |row| row.get::<_, String>(0))
            .and_then(|rows| rows.collect::<rusqlite::Result<Vec<_>>>())
            .map_err(|_| STORAGE)?;
        drop(affected);
        tx.execute("DELETE FROM archive_calls WHERE id=?1", [id])
            .map_err(|_| STORAGE)?;
        tx.commit().map_err(|_| STORAGE)?;
        let _ = DELETIONS.send(Deletion::Calls(ids.clone()));
        Ok(ids)
    }

    fn trim(&mut self, id: &str, track: &str, confirmed: bool) -> Result<(), &'static str> {
        if !confirmed || !valid_id(id) || !(track == "camera" || retry(track)) {
            return Err(INVALID);
        }
        let tx = self
            .0
            .transaction_with_behavior(TransactionBehavior::Immediate)
            .map_err(|_| STORAGE)?;
        media::ensure_call(&tx, id)?;
        // An in-flight write must never restore a deleted track.
        tx.execute(
            "INSERT INTO archive_trimmed(call_id,track) VALUES(?1,?2)
             ON CONFLICT(call_id,track) DO NOTHING",
            params![id, track],
        )
        .map_err(|_| STORAGE)?;
        tx.execute(
            "DELETE FROM archive_chunks WHERE call_id=?1 AND track=?2",
            params![id, track],
        )
        .map_err(|_| STORAGE)?;
        trim::scrub(&tx, id)?;
        tx.commit().map_err(|_| STORAGE)?;
        if track == "camera" {
            let _ = DELETIONS.send(Deletion::Camera(id.to_owned()));
        }
        Ok(())
    }

    pub(super) fn clear_calls(&mut self, confirmed: bool) -> Result<(), &'static str> {
        if !confirmed {
            return Err("Confirm before clearing history.");
        }
        let tx = self.0.transaction().map_err(|_| STORAGE)?;
        tx.execute("DELETE FROM archive_calls", [])
            .map_err(|_| STORAGE)?;
        tx.execute("DELETE FROM sessions", [])
            .map_err(|_| STORAGE)?;
        tx.commit().map_err(|_| STORAGE)?;
        let _ = DELETIONS.send(Deletion::All);
        Ok(())
    }
}
