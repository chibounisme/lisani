#[cfg(test)]
mod answers;
pub mod archive;
mod moments;
mod phrases;
mod records;
#[cfg(test)]
mod save;
mod schema;
#[cfg(test)]
mod tests;
pub mod usage;
#[cfg(test)]
use crate::{audio::Clip, wav::as_wav};
use crate::{studio, wav::from_wav};
#[cfg(test)]
use records::Save;
use records::{Details, Entry, Review, Stored, Summary};
use rusqlite::{Connection, Row};
#[cfg(test)]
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
            transcript IS NOT NULL OR reflection IS NOT NULL OR EXISTS(
                SELECT 1 FROM sessions sibling
                WHERE sibling.owner_id=sessions.id AND sibling.transcript IS NOT NULL
            ),content FROM sessions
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

    // Never return attachments as independent runs. Load only the requested WAV and JPEGs.
    pub(super) fn recording(
        &self,
        id: i64,
        requested: Option<u32>,
    ) -> Result<(i64, Option<u32>, Vec<u32>), &'static str> {
        let selected: Option<u32> = self
            .0
            .query_row(
                "SELECT answer_number FROM sessions WHERE id=?1 AND owner_id IS NULL",
                [id],
                |r| r.get(0),
            )
            .map_err(|_| CORRUPT)?;
        let Some(selected_number) = selected else {
            return if requested.is_some() {
                Err(CORRUPT)
            } else {
                Ok((id, None, vec![]))
            };
        };
        let mut target = if requested.is_none() || requested == selected {
            Some(id)
        } else {
            None
        };
        let mut numbers = vec![selected_number];
        let mut query = self
            .0
            .prepare("SELECT id,answer_number FROM sessions WHERE owner_id=?1 LIMIT 5")
            .map_err(|_| CORRUPT)?;
        let mut rows = query.query([id]).map_err(|_| CORRUPT)?;
        while let Some(row) = rows.next().map_err(|_| CORRUPT)? {
            let number: u32 = row.get(1).map_err(|_| CORRUPT)?;
            if requested == Some(number) {
                target = Some(row.get(0).map_err(|_| CORRUPT)?);
            }
            numbers.push(number);
        }
        numbers.sort_unstable();
        Ok((target.ok_or(CORRUPT)?, selected, numbers))
    }

    fn delete(&self, id: i64) -> Result<(), &'static str> {
        self.0
            .execute(
                "DELETE FROM sessions WHERE id=?1 AND owner_id IS NULL",
                [id],
            )
            .map_err(|_| STORAGE)?;
        Ok(())
    }

    #[cfg(test)]
    fn remove(&mut self, id: Option<i64>) -> Result<(), &'static str> {
        match id {
            Some(id) => self.delete(id),
            None => self.clear_calls(true),
        }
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
        db.details(
            id,
            answer_number,
            &session,
            &handle.state::<studio::SharedStudio>(),
        )
    })
    .await
}

impl History {
    fn details(
        &self,
        id: i64,
        answer_number: Option<u32>,
        session: &studio::Session,
        shared: &studio::SharedStudio,
    ) -> Result<Details, &'static str> {
        let (recording, selected_number, answer_numbers) = self.recording(id, answer_number)?;
        let entry = self.get(recording)?;
        session.check()?;
        // A damaged WAV must not hide the other answers or the speaker's notes.
        let take = if let Some(mut clip) = entry.wav.as_deref().and_then(|wav| from_wav(wav).ok()) {
            clip.interrupted = entry.interrupted;
            let mut studio = studio::lock(shared)?;
            session.check()?;
            Some(studio.insert(clip)?)
        } else {
            None
        };
        let phrases = phrases::restore(
            entry.spans.as_deref(),
            entry.transcript.as_deref(),
            take.as_ref(),
        );
        let (moments, frames) = self.checkpoints(recording, take.as_ref(), phrases.as_deref());
        session.check()?;
        Ok(Details {
            selected_number,
            answer_numbers,
            phrases,
            moments,
            frames,
            audio_unavailable: entry.wav.is_some() && take.is_none(),
            mark_ms: take.as_ref().and(entry.mark_ms),
            take,
            review: entry.review,
            transcript: entry.transcript,
            reflection: entry.reflection,
        })
    }
}

#[tauri::command]
pub async fn delete_session(app: tauri::AppHandle, id: i64) -> Result<(), &'static str> {
    with_history(app, move |db| db.delete(id)).await
}
