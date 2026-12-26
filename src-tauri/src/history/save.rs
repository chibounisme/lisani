use super::*;
use rusqlite::params;

impl History {
    pub(super) fn save(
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
        let id = transaction.last_insert_rowid();
        moments::store(
            &transaction,
            id,
            clip,
            request.transcript.as_deref(),
            &request.phrases,
            &request.moments,
            request.keep_camera
                && (request.batch.is_none() || clip.is_some_and(|c| !c.frames.is_empty())),
        )?;
        if let Some(batch) = &request.batch {
            batch.store(&transaction, id, &request)?;
        }
        if let Some(review) = request.review {
            let content = serde_json::to_string(&review).map_err(|_| INVALID)?;
            transaction
                .execute(
                    "INSERT INTO session_reviews(session_id,content) VALUES(?1,?2)",
                    params![id, content],
                )
                .map_err(|_| STORAGE)?;
        }
        session.check()?;
        if clip.is_some_and(|c| c.cancelled.load(Ordering::Acquire))
            || request
                .batch
                .as_ref()
                .is_some_and(answers::Batch::cancelled)
        {
            return Err(INVALID);
        }
        transaction.commit().map_err(|_| STORAGE)?;
        Ok(id)
    }
}
