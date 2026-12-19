mod answers;
mod moments;
mod phrases;
mod records;
mod save;
mod schema;
#[cfg(test)]
mod tests;
pub mod usage;
use crate::{
    audio::Clip,
    studio,
    wav::{as_wav, from_wav},
};
use records::{Details, Entry, Review, Save, Stored, Summary};
use rusqlite::{Connection, Row};
use std::sync::atomic::Ordering;
use tauri::Manager;

const STORAGE: &str = "Can’t access local history. Check the available disk space and try again.";
const CORRUPT: &str = "This saved practice can’t be opened.";
const INVALID: &str = "Check the practice details and try again.";

struct History(Connection);

fn context(row: &Row<'_>) -> (Option<Summary>, Option<Review>) {
    let summary = row
        .get::<_, String>("summary")
        .ok()
        .and_then(|json| serde_json::from_str(&json).ok())
        .filter(Summary::valid_conversation);
    // Damage in the optional review shouldn't prevent replay or deletion of a saved take.
    let review = summary.as_ref().and_then(|s| {
        let content = row.get_ref("content").ok()?.as_str().ok()?;
        Review::load(content, s)
    });
    (summary, review)
}

impl History {
    fn list(&self) -> Result<Vec<Entry>, &'static str> {
        let mut query = self
            .0
            .prepare(
                "SELECT id,created_ms,summary,wav IS NOT NULL,
            transcript IS NOT NULL OR reflection IS NOT NULL,content FROM sessions
            LEFT JOIN session_reviews ON session_id=id WHERE owner_id IS NULL ORDER BY id DESC",
            )
            .map_err(|_| STORAGE)?;
        let mut rows = query.query([]).map_err(|_| STORAGE)?;
        let mut entries = Vec::new();
        while let Some(row) = rows.next().map_err(|_| STORAGE)? {
            let (summary, review) = context(row);
            entries.push(Entry {
                id: row.get(0).map_err(|_| CORRUPT)?,
                created_ms: row.get(1).map_err(|_| CORRUPT)?,
                summary,
                has_audio: row.get(3).map_err(|_| CORRUPT)?,
                has_text: row.get(4).map_err(|_| CORRUPT)?,
                has_review: review.is_some(),
                listener: review.map(Review::listener),
            });
        }
        Ok(entries)
    }

    fn get(&self, id: i64) -> Result<Stored, &'static str> {
        self.0
            .query_row(
                "SELECT a.wav,a.transcript,run.reflection,a.mark_ms,a.interrupted,run.summary,content,spans
                FROM sessions a JOIN sessions run ON run.id=coalesce(a.owner_id,a.id)
                LEFT JOIN session_reviews r ON r.session_id=run.id
                LEFT JOIN session_phrases p ON p.session_id=a.id WHERE a.id=?1",
                [id],
                |row| {
                    Ok(Stored {
                        wav: row.get(0)?,
                        transcript: row.get(1)?,
                        reflection: row.get(2)?,
                        mark_ms: row.get(3)?,
                        interrupted: row.get(4)?,
                        review: context(row).1,
                        spans: row.get("spans").ok(),
                    })
                },
            )
            .map_err(|_| CORRUPT)
    }

    fn remove(&mut self, id: Option<i64>) -> Result<(), &'static str> {
        match id {
            Some(id) => self.0.execute(
                "DELETE FROM sessions WHERE id=?1 AND owner_id IS NULL",
                [id],
            ),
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
    let mut request = request;
    let (clip, session) = {
        let shared = app.state::<studio::SharedStudio>();
        let studio = studio::lock(&shared)?;
        if !studio.in_practice {
            return Err(INVALID);
        }
        if let Some(batch) = &mut request.batch {
            batch.resolve(&studio)?;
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
pub async fn session_details(
    app: tauri::AppHandle,
    id: i64,
    answer_number: Option<u32>,
) -> Result<Details, &'static str> {
    let handle = app.clone();
    let session = studio::lock(&app.state::<studio::SharedStudio>())?
        .session
        .clone();
    with_history(app, move |db| {
        let (recording, selected_number, answer_numbers) = db.recording(id, answer_number)?;
        let entry = db.get(recording)?;
        session.check()?;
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
        let phrases = phrases::restore(
            entry.spans.as_deref(),
            entry.transcript.as_deref(),
            take.as_ref(),
        );
        let (moments, frames) = db.checkpoints(recording, take.as_ref(), phrases.as_deref());
        session.check()?;
        Ok(Details {
            selected_number,
            answer_numbers,
            phrases,
            moments,
            frames,
            take,
            review: entry.review,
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
