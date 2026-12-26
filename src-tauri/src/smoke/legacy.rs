use crate::{audio::Clip, history, wav};
use rusqlite::{Connection, OpenFlags, params};
use serde_json::json;
use std::path::Path;
use tauri::{Manager, WebviewWindow};

// The old writer is gone. Exercise its reader with a row in the isolated smoke database.
pub(super) fn seed(
    window: &WebviewWindow,
    root: &Path,
    clip: &Clip,
    speech: bool,
) -> Result<(), String> {
    let local = window
        .path()
        .app_local_data_dir()
        .map_err(|e| e.to_string())?;
    if local != root {
        return Err("Expected an isolated history.".into());
    }
    let empty = tauri::async_runtime::block_on(history::history(window.app_handle().clone()))?;
    if !empty.is_empty() {
        return Err("History must start empty.".into());
    }
    let data = wav::as_wav(&clip.samples)?;
    let file = root.join("Practice/history.sqlite3");
    let mut db = Connection::open_with_flags(file, OpenFlags::SQLITE_OPEN_READ_WRITE)
        .map_err(|e| e.to_string())?;
    insert(&mut db, data, clip.duration_ms(), speech).map_err(|e| e.to_string())
}

fn insert(
    db: &mut Connection,
    audio: Vec<u8>,
    duration: usize,
    speech: bool,
) -> rusqlite::Result<()> {
    let tx = db.transaction()?;
    let words = "Wait until Thursday.";
    let summary = json!({"exercise":"release","followUp":false,"durationMs":duration});
    tx.execute(
        "INSERT INTO sessions(summary,wav,transcript,interrupted) VALUES(?1,?2,?3,0)",
        params![summary.to_string(), audio, words],
    )?;
    if speech {
        let id = tx.last_insert_rowid();
        let spans = json!([[0, duration, words.len()]]);
        tx.execute(
            "INSERT INTO session_phrases(session_id,spans) VALUES(?1,?2)",
            params![id, spans.to_string()],
        )?;
        let moments = json!([{"kind":"clarity","startMs":0,"endMs":duration,
            "original":"Thursday","suggestion":"this Thursday","status":"confirmed"}]);
        tx.execute(
            "INSERT INTO session_moments(session_id,moments) VALUES(?1,?2)",
            params![id, moments.to_string()],
        )?;
    }
    tx.commit()
}
