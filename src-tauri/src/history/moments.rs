use super::{History, phrases::Segment};
#[cfg(test)]
use super::{INVALID, STORAGE};
#[cfg(test)]
use crate::audio::Clip;
use crate::{
    audio::Take,
    camera::{self, Frame},
};
#[cfg(test)]
use rusqlite::{Connection, params};
use serde::{Deserialize, Serialize};
#[cfg(test)]
use std::sync::atomic::Ordering;

const MAX_MOMENTS: usize = 12;

#[derive(Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
enum Kind {
    Repetition,
    Prolongation,
    Block,
    Visual,
    Articulation,
    Grammar,
    Clarity,
    Pace,
    Filler,
    Pause,
    Restart,
}

#[derive(Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
enum Status {
    Confirmed,
    Dismissed,
}

#[derive(Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(super) struct Moment {
    kind: Kind,
    start_ms: usize,
    end_ms: usize,
    #[serde(skip_serializing_if = "Option::is_none")]
    original: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    suggestion: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    status: Option<Status>,
}

fn bounded(text: &str) -> bool {
    !text.is_empty()
        && text.trim() == text
        && text.len() <= 1200
        && !text.contains(char::is_control)
}

impl Moment {
    fn supported(&self, duration_ms: usize, frames: &[Frame], phrases: &[Segment]) -> bool {
        let range = self.start_ms..self.end_ms;
        if range.is_empty() || range.end > duration_ms {
            return false;
        }
        // Only language feedback may contain words, anchored to a retained phrase.
        if matches!(self.kind, Kind::Grammar | Kind::Clarity) {
            let (Some(quote), Some(change)) = (&self.original, &self.suggestion) else {
                return false;
            };
            return bounded(quote)
                && bounded(change)
                && quote != change
                && phrases.iter().any(|p| {
                    p.start_ms < range.end && p.end_ms > range.start && p.text.contains(quote)
                });
        }
        if self.original.is_some() || self.suggestion.is_some() {
            return false;
        }
        if matches!(self.kind, Kind::Block | Kind::Pause | Kind::Visual) && range.len() < 400 {
            return false;
        }
        if matches!(self.kind, Kind::Visual | Kind::Articulation) {
            let first = frames.partition_point(|f| (f.at_ms as usize) < range.start);
            let end = frames.partition_point(|f| (f.at_ms as usize) < range.end);
            let sequence = &frames[first..end];
            return sequence.len() >= 3
                && sequence.windows(2).all(|s| s[1].at_ms - s[0].at_ms <= 400);
        }
        true
    }
}

#[cfg(test)]
pub(super) fn store(
    db: &Connection,
    id: i64,
    clip: Option<&Clip>,
    transcript: Option<&str>,
    segments: &[Segment],
    moments: &[Moment],
    keep_camera: bool,
) -> Result<(), &'static str> {
    let mut phrases = &[][..];
    if let Some(spans) = super::phrases::encode(clip, transcript, segments) {
        db.execute(
            "INSERT INTO session_phrases(session_id,spans) VALUES(?1,?2)",
            params![id, spans],
        )
        .map_err(|_| STORAGE)?;
        phrases = segments;
    }
    if !keep_camera && moments.is_empty() {
        return Ok(());
    }
    let clip = clip
        .filter(|c| !c.interrupted && c.speech_verified.load(Ordering::Acquire))
        .ok_or(INVALID)?;
    let duration = clip.duration_ms();
    let frames: &[Frame] = if keep_camera {
        if !camera::valid_frames(&clip.frames, duration) {
            return Err(INVALID);
        }
        &clip.frames
    } else {
        &[]
    };
    if moments.len() > MAX_MOMENTS
        || !moments
            .iter()
            .all(|m| m.supported(duration, frames, phrases))
    {
        return Err(INVALID);
    }
    if !moments.is_empty() {
        let json = serde_json::to_string(moments).map_err(|_| INVALID)?;
        db.execute(
            "INSERT INTO session_moments(session_id,moments) VALUES(?1,?2)",
            params![id, json],
        )
        .map_err(|_| STORAGE)?;
    }
    if !frames.is_empty() {
        let mut insert = db
            .prepare("INSERT INTO session_frames(session_id,at_ms,jpeg) VALUES(?1,?2,?3)")
            .map_err(|_| STORAGE)?;
        for frame in frames {
            insert
                .execute(params![id, frame.at_ms, frame.jpeg])
                .map_err(|_| STORAGE)?;
        }
    }
    Ok(())
}

impl History {
    fn frames(&self, id: i64, duration_ms: usize) -> Option<Vec<Frame>> {
        let mut select = self
            .0
            .prepare("SELECT at_ms,jpeg FROM session_frames WHERE session_id=?1 ORDER BY at_ms")
            .ok()?;
        let mut rows = select.query([id]).ok()?;
        let mut frames = Vec::new();
        let mut remaining = camera::MAX_CLIP_BYTES;
        while let Some(row) = rows.next().ok()? {
            let jpeg = row.get_ref(1).ok()?.as_blob().ok()?;
            if jpeg.len() > camera::MAX_FRAME_BYTES || frames.len() == camera::MAX_FRAMES {
                return None;
            }
            remaining = remaining.checked_sub(jpeg.len())?;
            frames.push(Frame {
                at_ms: row.get(0).ok()?,
                jpeg: jpeg.to_vec(),
            });
        }
        camera::valid_frames(&frames, duration_ms).then_some(frames)
    }

    pub(super) fn checkpoints(
        &self,
        id: i64,
        take: Option<&Take>,
        phrases: Option<&[Segment]>,
    ) -> (Vec<Moment>, Vec<Frame>) {
        let Some(take) = take.filter(|t| !t.interrupted) else {
            return Default::default();
        };
        let frames = self.frames(id, take.duration_ms).unwrap_or_default();
        let json: Option<String> = self.0.query_row(
            "SELECT moments FROM session_moments WHERE session_id=?1 AND length(CAST(moments AS BLOB))<=131072",
            [id], |row|row.get(0)
        ).ok();
        // Losing optional camera data must not prevent audio checkpoints or playback.
        let mut moments = json
            .and_then(|j| serde_json::from_str::<Vec<Moment>>(&j).ok())
            .filter(|items| items.len() <= MAX_MOMENTS)
            .unwrap_or_default();
        moments.retain(|m| m.supported(take.duration_ms, &frames, phrases.unwrap_or_default()));
        (moments, frames)
    }
}
