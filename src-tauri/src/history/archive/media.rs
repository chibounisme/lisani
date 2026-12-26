use super::{CORRUPT, History, INVALID, STORAGE, retry, valid_id};
use crate::audio::RATE;
use base64::{Engine, engine::general_purpose::STANDARD};
use image::{ImageFormat, ImageReader};
use rusqlite::{Connection, TransactionBehavior, params};
use serde::{Deserialize, Serialize};
use std::io::Cursor;

const MAX_MS: u64 = 120_000;
const MAX_AUDIO: usize = MAX_MS as usize * (RATE / 1000) * 2;
pub(super) const MAX_JPEG: usize = 256 * 1024;
const MAX_BATCH: usize = 8 * 1024 * 1024;
const MAX_WINDOW: usize = 32 * 1024 * 1024;

#[derive(Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Chunk {
    pub track: String,
    pub at_ms: u64,
    pub duration_ms: u64,
    pub data: String,
}

fn valid_track(track: &str) -> bool {
    matches!(track, "you" | "partner" | "camera") || retry(track)
}

fn valid(track: &str, at: u64, duration: u64, bytes: &[u8]) -> bool {
    if !valid_track(track) || duration > MAX_MS || at > u64::from(u32::MAX) - duration.max(1) {
        return false;
    }
    if track == "camera" {
        return (5..=MAX_JPEG).contains(&bytes.len())
            && bytes.starts_with(&[0xff, 0xd8])
            && bytes.ends_with(&[0xff, 0xd9])
            && matches!(
                ImageReader::with_format(Cursor::new(bytes), ImageFormat::Jpeg).into_dimensions(),
                Ok((1..=2048, 1..=2048))
            );
    }
    audio_length(duration, bytes.len())
}

pub(super) fn audio_length(duration: u64, size: usize) -> bool {
    // A partial final millisecond may round either way. Never accept a split sample.
    let samples_per_ms = RATE / 1000;
    (1..=MAX_MS).contains(&duration)
        && (2..=MAX_AUDIO).contains(&size)
        && size.is_multiple_of(2)
        && (size / 2).abs_diff(duration as usize * samples_per_ms) < samples_per_ms
}

pub(super) fn ensure_call(db: &Connection, id: &str) -> Result<(), &'static str> {
    let present: bool = db
        .query_row(
            "SELECT EXISTS(SELECT 1 FROM archive_calls WHERE id=?1)",
            [id],
            |row| row.get(0),
        )
        .map_err(|_| STORAGE)?;
    present.then_some(()).ok_or(CORRUPT)
}

impl History {
    pub(super) fn append(&mut self, id: &str, chunks: Vec<Chunk>) -> Result<(), &'static str> {
        if !valid_id(id) || !(1..=256).contains(&chunks.len()) {
            return Err(INVALID);
        }
        let mut batch = Vec::with_capacity(chunks.len());
        let mut remaining = MAX_BATCH;
        for Chunk {
            track,
            at_ms,
            duration_ms,
            data,
        } in chunks
        {
            let limit = if track == "camera" {
                MAX_JPEG
            } else {
                MAX_AUDIO
            };
            if data.len() > limit.min(remaining).div_ceil(3) * 4 {
                return Err(INVALID);
            }
            let bytes = STANDARD.decode(data).map_err(|_| INVALID)?;
            remaining = remaining.checked_sub(bytes.len()).ok_or(INVALID)?;
            if !valid(&track, at_ms, duration_ms, &bytes) {
                return Err(INVALID);
            }
            batch.push((track, at_ms as i64, duration_ms as i64, bytes));
        }

        let tx = self
            .0
            .transaction_with_behavior(TransactionBehavior::Immediate)
            .map_err(|_| STORAGE)?;
        ensure_call(&tx, id)?;
        let mut insert = tx
            .prepare(
                "INSERT INTO archive_chunks(call_id,track,at_ms,duration_ms,data)
             SELECT ?1,?2,?3,?4,?5 WHERE NOT EXISTS(
                SELECT 1 FROM archive_trimmed WHERE call_id=?1 AND track=?2
             ) ON CONFLICT(call_id,track,at_ms) DO NOTHING",
            )
            .map_err(|_| STORAGE)?;
        for (track, at, duration, bytes) in batch {
            let values = params![id, track, at, duration, bytes];
            if insert.execute(values).map_err(|_| STORAGE)? == 0 {
                // Retrying an acknowledged batch is safe only when every byte matches.
                let same: bool = tx
                    .query_row(
                        "SELECT EXISTS(SELECT 1 FROM archive_chunks
                     WHERE call_id=?1 AND track=?2 AND at_ms=?3 AND duration_ms=?4 AND data=?5)",
                        values,
                        |row| row.get(0),
                    )
                    .map_err(|_| STORAGE)?;
                if !same {
                    return Err(INVALID);
                }
            }
        }
        drop(insert);
        tx.commit().map_err(|_| STORAGE)
    }

    pub(super) fn media(
        &mut self,
        id: &str,
        start: u64,
        end: u64,
        track: Option<&str>,
    ) -> Result<Vec<Chunk>, &'static str> {
        if !valid_id(id)
            || start >= end
            || end > i64::MAX as u64
            || track.is_some_and(|t| !valid_track(t))
        {
            return Err(INVALID);
        }
        let tx = self.0.transaction().map_err(|_| STORAGE)?;
        ensure_call(&tx, id)?;
        let mut query = tx
            .prepare(
                "SELECT track,at_ms,duration_ms,data FROM archive_chunks
             WHERE call_id=?1 AND at_ms>=?2 AND at_ms<?3 AND at_ms + max(duration_ms,1)>?4
               AND (?5 IS NULL OR track=?5) ORDER BY at_ms,track",
            )
            .map_err(|_| STORAGE)?;
        let mut rows = query
            .query(params![
                id,
                start.saturating_sub(MAX_MS) as i64,
                end as i64,
                start as i64,
                track
            ])
            .map_err(|_| STORAGE)?;
        let mut items = Vec::new();
        let mut remaining = MAX_WINDOW;
        let mut damaged = false;
        while let Some(row) = rows.next().map_err(|_| STORAGE)? {
            let track: String = row.get(0).map_err(|_| CORRUPT)?;
            let (Ok(at), Ok(duration)) = (row.get::<_, u32>(1), row.get::<_, u32>(2)) else {
                damaged = true;
                continue;
            };
            let at_ms = u64::from(at);
            let duration_ms = u64::from(duration);
            let bytes = row
                .get_ref(3)
                .map_err(|_| CORRUPT)?
                .as_blob()
                .map_err(|_| CORRUPT)?;
            if !valid(&track, at_ms, duration_ms, bytes) {
                damaged = true;
                continue;
            }
            if items.len() >= 32_768 || bytes.len() > remaining {
                return Err("Choose a shorter playback range.");
            }
            remaining -= bytes.len();
            items.push(Chunk {
                track,
                at_ms,
                duration_ms,
                data: STANDARD.encode(bytes),
            });
        }
        if damaged && items.is_empty() {
            return Err(CORRUPT);
        }
        Ok(items)
    }
}
