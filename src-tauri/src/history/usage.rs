use super::{History, STORAGE, with_history};
use crate::{conversation::MODEL, studio};
use rusqlite::params;
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager};

#[cfg(test)]
mod tests;

const INVALID: &str = "Can’t read the local usage records.";
const BUSY: &str = "Finish the conversation or voice test before clearing usage.";

#[derive(Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum Kind {
    Live,
    Opening,
    Answer,
    Feedback,
    Test,
}

// Old token-based records remain readable but are never created by a Live session.
#[derive(Clone, Copy, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Tokens {
    pub input: u32,
    pub output: u32,
    pub cached: u32,
    pub audio_input: u32,
    pub audio_output: u32,
}

#[derive(Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Metrics {
    pub model: String,
    pub kind: Kind,
    pub duration_ms: usize,
    pub cost_usd: Option<f64>,
    pub tokens: Option<Tokens>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub active_ms: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub video_ms: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub answers: Option<u32>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Entry {
    id: i64,
    session_id: i64,
    created_ms: i64,
    #[serde(flatten)]
    metrics: Metrics,
}

impl Metrics {
    fn valid_duration(&self) -> bool {
        match (self.active_ms, self.video_ms, self.answers) {
            (Some(active), Some(video), Some(answers)) if self.model == MODEL => {
                self.tokens.is_none()
                    && self.cost_usd.is_some()
                    && video <= active
                    && self.duration_ms <= active as usize
                    && self.duration_ms as u64 <= u64::from(answers) * 120_000
                    && (matches!(self.kind, Kind::Live)
                        || matches!(self.kind, Kind::Test)
                            && answers == 0
                            && self.duration_ms == 0
                            && video == 0)
            }
            (None, None, None) if self.model != MODEL => {
                !matches!(self.kind, Kind::Live)
                    && self.duration_ms <= 120_000
                    && (matches!(self.kind, Kind::Answer) || self.duration_ms == 0)
            }
            _ => false,
        }
    }
}

impl Entry {
    fn validate(&self) -> Result<(), &'static str> {
        let metrics = &self.metrics;
        // IDs must round-trip through JS numbers. SQLite dates end at 9999-12-31.
        if !(1..1_i64 << 53).contains(&self.id)
            || !(1..=self.id).contains(&self.session_id)
            || !(0..253_402_300_800_000).contains(&self.created_ms)
            || metrics.cost_usd.is_some_and(f64::is_sign_negative)
            || !metrics.valid_duration()
            || metrics.tokens.is_some_and(|tokens| {
                tokens.cached > tokens.input
                    || tokens.audio_input > tokens.input
                    || tokens.audio_output > tokens.output
            })
        {
            return Err(INVALID);
        }
        Ok(())
    }
}

impl History {
    fn usage_table(&self) -> Result<(), &'static str> {
        self.0
            .execute_batch(
                "CREATE TABLE IF NOT EXISTS usage(
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    session_id INTEGER,
                    created_ms INTEGER NOT NULL DEFAULT (CAST(unixepoch('subsec')*1000 AS INTEGER)),
                    metrics TEXT NOT NULL
                ) STRICT;",
            )
            .map_err(|_| STORAGE)
    }

    fn record_usage(
        &mut self,
        session_id: Option<i64>,
        metrics: Metrics,
        current: impl FnOnce() -> Result<(), &'static str>,
    ) -> Result<i64, &'static str> {
        self.usage_table()?;
        let json = serde_json::to_string(&metrics).map_err(|_| INVALID)?;
        let tx = self.0.transaction().map_err(|_| STORAGE)?;
        tx.execute(
            "INSERT INTO usage(session_id,metrics) VALUES(?1,?2)",
            params![session_id, json],
        )
        .map_err(|_| STORAGE)?;
        // The first saved reply's row ID identifies this conversation across app restarts.
        let id = session_id.unwrap_or_else(|| tx.last_insert_rowid());
        current()?;
        tx.commit().map_err(|_| STORAGE)?;
        Ok(id)
    }

    fn finish_usage(&self, id: i64, metrics: Metrics) -> Result<(), &'static str> {
        let json = serde_json::to_string(&metrics).map_err(|_| INVALID)?;
        // Update only. A concurrent clear must never resurrect a deleted record.
        self.0
            .execute("UPDATE usage SET metrics=?1 WHERE id=?2", params![json, id])
            .map_err(|_| STORAGE)?;
        Ok(())
    }

    fn list_usage(&self) -> Result<Vec<Entry>, &'static str> {
        self.usage_table()?;
        let mut query = self
            .0
            .prepare(
                "SELECT id,coalesce(session_id,id),created_ms,metrics FROM usage ORDER BY id DESC",
            )
            .map_err(|_| STORAGE)?;
        let mut rows = query.query([]).map_err(|_| STORAGE)?;
        let mut entries = Vec::new();
        while let Some(row) = rows.next().map_err(|_| STORAGE)? {
            let json: String = row.get(3).map_err(|_| INVALID)?;
            let entry = Entry {
                id: row.get(0).map_err(|_| INVALID)?,
                session_id: row.get(1).map_err(|_| INVALID)?,
                created_ms: row.get(2).map_err(|_| INVALID)?,
                metrics: serde_json::from_str(&json).map_err(|_| INVALID)?,
            };
            entry.validate()?;
            entries.push(entry);
        }
        Ok(entries)
    }

    fn clear_usage(&mut self, state: &studio::SharedStudio) -> Result<(), &'static str> {
        self.usage_table()?;
        let tx = self.0.transaction().map_err(|_| STORAGE)?;
        tx.execute("DELETE FROM usage", []).map_err(|_| STORAGE)?;
        if studio::lock(state)?.conversation.is_some() {
            return Err(BUSY);
        }
        tx.commit().map_err(|_| STORAGE)
    }
}

pub async fn record(
    app: AppHandle,
    session_id: Option<i64>,
    metrics: Metrics,
    current: impl FnOnce() -> Result<(), &'static str> + Send + 'static,
) -> Result<i64, &'static str> {
    with_history(app, move |db| db.record_usage(session_id, metrics, current)).await
}

pub async fn finish(app: AppHandle, id: i64, metrics: Metrics) -> Result<(), &'static str> {
    with_history(app, move |db| db.finish_usage(id, metrics)).await
}

#[tauri::command]
pub async fn list_usage(app: AppHandle) -> Result<Vec<Entry>, &'static str> {
    with_history(app, |db| db.list_usage()).await
}

#[tauri::command]
pub async fn clear_usage(app: AppHandle, confirmed: bool) -> Result<(), &'static str> {
    if !confirmed {
        return Err("Confirm before clearing usage.");
    }
    let handle = app.clone();
    with_history(app, move |db| {
        db.clear_usage(&handle.state::<studio::SharedStudio>())
    })
    .await
}
