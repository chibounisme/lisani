use super::{History, STORAGE, archive::valid_id, with_history};
use crate::{conversation::MODEL, studio};
use rusqlite::params;
use std::collections::HashMap;
use tauri::{AppHandle, Manager};

mod entry;
mod review;
pub use entry::{Entry, Kind, Metering, Metrics, Tokens};
pub(crate) use review::begin_review;
#[cfg(test)]
mod tests;

const INVALID: &str = "error.usage";
const BUSY: &str = "error.finishCall";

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

    // Resolve links only while reading. Usage outlives deleted calls and never stores their IDs.
    fn usage_links(&self) -> rusqlite::Result<HashMap<i64, String>> {
        let mut query = self.0.prepare(
            "SELECT json_extract(meta,'$.usageId') AS root, id FROM archive_calls
             WHERE CASE WHEN json_valid(meta) THEN
                 json_type(meta,'$.usageId')='integer'
                 AND json_extract(meta,'$.usageId') BETWEEN 1 AND 9007199254740991
                 AND json_type(meta,'$.id')='text' AND json_extract(meta,'$.id')=id
                 AND json_type(meta,'$.version')='integer' AND json_extract(meta,'$.version')=1
                 AND json_extract(meta,'$.status') IN ('complete','partial')
                 AND json_type(meta,'$.createdMs')='integer'
                 AND json_extract(meta,'$.createdMs')=created_ms
                 AND created_ms BETWEEN 0 AND 253402300799999
                 AND json_type(meta,'$.durationMs')='integer'
                 AND json_extract(meta,'$.durationMs') BETWEEN 0 AND 4294967295
                 AND json_extract(meta,'$.parentId') IS parent_id
                 AND (parent_id IS NULL OR json_type(meta,'$.parentId')='text')
             END
             GROUP BY root HAVING count(*)=1",
        )?;
        let mut rows = query.query([])?;
        let mut links = HashMap::new();
        while let Some(row) = rows.next()? {
            if let Ok(id) = row.get_ref(1)?.as_str()
                && valid_id(id)
            {
                links.insert(row.get(0)?, id.to_owned());
            }
        }
        Ok(links)
    }

    fn list_usage(&self) -> Result<Vec<Entry>, &'static str> {
        self.usage_table()?;
        let mut query = self
            .0
            .prepare("SELECT id,session_id,created_ms,metrics FROM usage ORDER BY id DESC")
            .map_err(|_| STORAGE)?;
        let mut rows = query.query([]).map_err(|_| STORAGE)?;
        let mut entries = Vec::new();
        let mut links = None;
        while let Some(row) = rows.next().map_err(|_| STORAGE)? {
            let id = row.get(0).map_err(|_| INVALID)?;
            let parent: Option<i64> = row.get(1).map_err(|_| INVALID)?;
            let json: String = row.get(3).map_err(|_| INVALID)?;
            let mut entry = Entry {
                id,
                session_id: parent.unwrap_or(id),
                created_ms: row.get(2).map_err(|_| INVALID)?,
                call_id: None,
                metrics: serde_json::from_str(&json).map_err(|_| INVALID)?,
            };
            entry.validate()?;
            if parent.is_none() && matches!(entry.metrics.kind, Kind::Live) {
                entry.call_id = links
                    .get_or_insert_with(|| self.usage_links().unwrap_or_default())
                    .remove(&id);
            }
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
        return Err("error.confirmUsage");
    }
    let handle = app.clone();
    with_history(app, move |db| {
        db.clear_usage(&handle.state::<studio::SharedStudio>())
    })
    .await
}
