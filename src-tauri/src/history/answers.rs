use super::{
    CORRUPT, History, INVALID, STORAGE, Save, as_wav,
    moments::{self, Moment},
    phrases::Segment,
};
use crate::{audio::Clip, studio::Studio};
use rusqlite::{Connection, params};
use serde::Deserialize;
use std::{
    collections::HashSet,
    sync::{Arc, atomic::Ordering},
};

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(super) struct Batch {
    selected_number: u32,
    others: Vec<Replay>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct Replay {
    answer_number: u32,
    audio_id: u32,
    transcript: Option<String>,
    mark_ms: Option<u32>,
    #[serde(default)]
    phrases: Vec<Segment>,
    #[serde(default)]
    moments: Vec<Moment>,
    #[serde(skip)]
    clip: Option<Arc<Clip>>,
}

impl Batch {
    pub(super) fn resolve(&mut self, studio: &Studio) -> Result<(), &'static str> {
        if !(1..=5).contains(&self.others.len()) {
            return Err(INVALID);
        }
        for other in &mut self.others {
            other.clip = Some(studio.clip(other.audio_id)?);
        }
        Ok(())
    }

    pub(super) fn cancelled(&self) -> bool {
        self.others.iter().any(|r| {
            r.clip
                .as_ref()
                .is_none_or(|c| c.cancelled.load(Ordering::Acquire))
        })
    }

    pub(super) fn store(
        &self,
        db: &Connection,
        id: i64,
        request: &Save,
    ) -> Result<(), &'static str> {
        let totals = request.summary.conversation.as_ref().ok_or(INVALID)?;
        let available = 1 + self.others.len() as u32;
        if available > 6
            || available > totals.answers
            || request.summary.follow_up != (self.selected_number > 1)
            || request
                .review
                .as_ref()
                .is_some_and(|r| r.answer_number != self.selected_number)
        {
            return Err(INVALID);
        }
        // Only the tail still in memory can be included. A partner change starts a different run.
        let range = (totals.answers - available + 1)..=totals.answers;
        if !range.contains(&self.selected_number) {
            return Err(INVALID);
        }
        let mut takes = HashSet::from([request.audio_id.ok_or(INVALID)?]);
        let mut numbers = HashSet::from([self.selected_number]);
        let mut duration = request.summary.duration_ms.ok_or(INVALID)? as usize;
        db.execute(
            "UPDATE sessions SET answer_number=?1 WHERE id=?2",
            params![self.selected_number, id],
        )
        .map_err(|_| STORAGE)?;
        for other in &self.others {
            let clip = other.clip.as_deref().ok_or(INVALID)?;
            if !range.contains(&other.answer_number)
                || !takes.insert(other.audio_id)
                || !numbers.insert(other.answer_number)
                || clip.interrupted
                || !clip.speech_verified.load(Ordering::Acquire)
                || other
                    .mark_ms
                    .is_some_and(|m| m as usize >= clip.duration_ms())
                || other
                    .transcript
                    .as_ref()
                    .is_some_and(|t| request.transcript.is_none() || t.len() > 64_000)
            {
                return Err(INVALID);
            }
            duration += clip.duration_ms();
            db.execute(
                "INSERT INTO sessions(owner_id,answer_number,summary,wav,transcript,mark_ms,interrupted)
                 VALUES(?1,?2,'{}',?3,?4,?5,0)",
                params![
                    id,
                    other.answer_number,
                    as_wav(&clip.samples)?,
                    other.transcript,
                    other.mark_ms
                ],
            )
            .map_err(|_| STORAGE)?;
            moments::store(
                db,
                db.last_insert_rowid(),
                Some(clip),
                other.transcript.as_deref(),
                &other.phrases,
                &other.moments,
                request.keep_camera,
            )?;
        }
        if duration > totals.recording_ms as usize
            || (available == totals.answers && duration != totals.recording_ms as usize)
        {
            return Err(INVALID);
        }
        Ok(())
    }
}

impl History {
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
}
