use super::{History, STORAGE, with_history};
use crate::{conversation::MODEL, studio};
use rusqlite::params;
use tauri::{AppHandle, Manager};

mod entry;
mod review;
pub use entry::{Entry, Kind, Metering, Metrics, Tokens};
pub(crate) use review::begin_review;
#[cfg(test)]
mod tests;

const INVALID: &str = "Can’t read the local usage records.";
const BUSY: &str = "Finish the conversation before clearing usage.";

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
