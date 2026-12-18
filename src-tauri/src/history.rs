mod records;
#[cfg(test)]
mod tests;
pub mod usage;
use crate::{
    audio::Clip,
    studio,
    wav::{as_wav, from_wav},
};
use records::{Details, Entry, Save, Stored};
use rusqlite::{Connection, params};
use std::{fs::DirBuilder, path::Path, sync::atomic::Ordering};
use tauri::Manager;

const STORAGE: &str = "Can’t access local history. Check the available disk space and try again.";
const CORRUPT: &str = "This saved practice can’t be opened.";
const INVALID: &str = "Check the practice details and try again.";

struct History(Connection);

impl History {
    fn open(directory: &Path) -> Result<Self, &'static str> {
        let mut folder = DirBuilder::new();
        #[cfg(unix)]
        std::os::unix::fs::DirBuilderExt::mode(&mut folder, 0o700);
        folder
            .recursive(true)
            .create(directory)
            .map_err(|_| STORAGE)?;
        let db = Connection::open(directory.join("history.sqlite3")).map_err(|_| STORAGE)?;
        db.execute_batch(
            "PRAGMA secure_delete=ON; PRAGMA foreign_keys=ON; PRAGMA trusted_schema=OFF;",
        )
        .map_err(|_| STORAGE)?;
        let version: i32 = db
            .query_row("PRAGMA user_version", [], |row| row.get(0))
            .map_err(|_| STORAGE)?;
        match version {
            0 => db
                .execute_batch(
                    "BEGIN IMMEDIATE;
                CREATE TABLE IF NOT EXISTS sessions(
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    created_ms INTEGER NOT NULL DEFAULT (CAST(unixepoch('subsec')*1000 AS INTEGER)),
                    summary TEXT NOT NULL,
                    wav BLOB, transcript TEXT, reflection TEXT, mark_ms INTEGER,
                    interrupted INTEGER NOT NULL
                ) STRICT;
                PRAGMA user_version=1;
                COMMIT;",
                )
                .map_err(|_| STORAGE)?,
            1 => {}
            _ => return Err("This history needs a newer version of Lisani."),
        }
        Ok(Self(db))
    }

    fn save(
        &mut self,
        request: Save,
        clip: Option<&Clip>,
        session: &studio::Session,
    ) -> Result<i64, &'static str> {
        request.validate(clip)?;
        let wav = clip.map(|c| as_wav(&c.samples)).transpose()?;
        let summary = serde_json::to_string(&request.summary).map_err(|_| INVALID)?;
        let transaction = self.0.transaction().map_err(|_| STORAGE)?;
        transaction
            .execute(
                "INSERT INTO sessions(summary,wav,transcript,reflection,mark_ms,interrupted)
            VALUES(?1,?2,?3,?4,?5,?6)",
                params![
                    summary,
                    wav,
                    request.transcript,
                    request.reflection,
                    request.mark_ms,
                    clip.is_some_and(|c| c.interrupted)
                ],
            )
            .map_err(|_| STORAGE)?;
        session.check()?;
        if clip.is_some_and(|c| c.cancelled.load(Ordering::Acquire)) {
            return Err(INVALID);
        }
        transaction.commit().map_err(|_| STORAGE)?;
        Ok(self.0.last_insert_rowid())
    }

    fn list(&self) -> Result<Vec<Entry>, &'static str> {
        let mut query = self
            .0
            .prepare(
                "SELECT id,created_ms,summary,wav IS NOT NULL,
            transcript IS NOT NULL OR reflection IS NOT NULL FROM sessions ORDER BY id DESC",
            )
            .map_err(|_| STORAGE)?;
        let mut rows = query.query([]).map_err(|_| STORAGE)?;
        let mut entries = Vec::new();
        while let Some(row) = rows.next().map_err(|_| STORAGE)? {
            let summary = row
                .get::<_, String>(2)
                .ok()
                .and_then(|json| serde_json::from_str(&json).ok())
                .filter(records::Summary::valid_conversation);
            entries.push(Entry {
                id: row.get(0).map_err(|_| CORRUPT)?,
                created_ms: row.get(1).map_err(|_| CORRUPT)?,
                summary,
                has_audio: row.get(3).map_err(|_| CORRUPT)?,
                has_text: row.get(4).map_err(|_| CORRUPT)?,
            });
        }
        Ok(entries)
    }

    fn get(&self, id: i64) -> Result<Stored, &'static str> {
        self.0
            .query_row(
                "SELECT wav, transcript,reflection,mark_ms,interrupted FROM sessions WHERE id=?1",
                [id],
                |row| {
                    Ok(Stored {
                        wav: row.get(0)?,
                        transcript: row.get(1)?,
                        reflection: row.get(2)?,
                        mark_ms: row.get(3)?,
                        interrupted: row.get(4)?,
                    })
                },
            )
            .map_err(|_| CORRUPT)
    }

    fn remove(&mut self, id: Option<i64>) -> Result<(), &'static str> {
        match id {
            Some(id) => self.0.execute("DELETE FROM sessions WHERE id=?1", [id]),
            None => self.0.execute("DELETE FROM sessions", []),
        }
        .map_err(|_| STORAGE)?;
        Ok(())
    }
}

async fn with_history<T: Send + 'static>(
    app: tauri::AppHandle,
    action: impl FnOnce(&mut History) -> Result<T, &'static str> + Send + 'static,
) -> Result<T, &'static str> {
    let directory = app
        .path()
        .app_local_data_dir()
        .map_err(|_| STORAGE)?
        .join("Practice");
    tauri::async_runtime::spawn_blocking(move || action(&mut History::open(&directory)?))
        .await
        .map_err(|_| STORAGE)?
}

#[tauri::command]
pub async fn save_session(app: tauri::AppHandle, request: Save) -> Result<i64, &'static str> {
    let (clip, session) = {
        let shared = app.state::<studio::SharedStudio>();
        let studio = studio::lock(&shared)?;
        if !studio.in_practice {
            return Err(INVALID);
        }
        (
            request.audio_id.map(|id| studio.clip(id)).transpose()?,
            studio.session.clone(),
        )
    };
    with_history(app, move |db| db.save(request, clip.as_deref(), &session)).await
}

#[tauri::command]
pub async fn history(app: tauri::AppHandle) -> Result<Vec<Entry>, &'static str> {
    with_history(app, |db| db.list()).await
}

#[tauri::command]
pub async fn session_details(app: tauri::AppHandle, id: i64) -> Result<Details, &'static str> {
    let handle = app.clone();
    let session = studio::lock(&app.state::<studio::SharedStudio>())?
        .session
        .clone();
    with_history(app, move |db| {
        let entry = db.get(id)?;
        let take = entry
            .wav
            .map(|bytes| {
                let mut clip = from_wav(&bytes)?;
                clip.interrupted = entry.interrupted;
                let shared = handle.state::<studio::SharedStudio>();
                let mut studio = studio::lock(&shared)?;
                session.check()?;
                studio.insert(clip)
            })
            .transpose()?;
        Ok(Details {
            take,
            transcript: entry.transcript,
            reflection: entry.reflection,
            mark_ms: entry.mark_ms,
        })
    })
    .await
}

#[tauri::command]
pub async fn delete_session(app: tauri::AppHandle, id: i64) -> Result<(), &'static str> {
    with_history(app, move |db| db.remove(Some(id))).await
}

#[tauri::command]
pub async fn delete_history(app: tauri::AppHandle, confirmed: bool) -> Result<(), &'static str> {
    if !confirmed {
        return Err("Confirm before clearing history.");
    }
    with_history(app, |db| db.remove(None)).await
}
