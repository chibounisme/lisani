use super::media;
use rusqlite::Connection;
use serde::Deserialize;
use serde_json::{Value, json};
use std::collections::BTreeMap;

const TRACKS: [&str; 2] = ["you", "partner"];
const EXPECTED: &str = "_voiceCoverage";
type Ranges = BTreeMap<String, Vec<[u32; 2]>>;

// This reads durations and byte lengths from the time index, never the recordings.
pub(super) const AUDIO: &str =
    "SELECT track,at_ms,duration_ms,length(data) FROM archive_chunks INDEXED BY archive_time
     WHERE call_id=?1 AND track<>'camera' ORDER BY at_ms,track";

pub(super) fn ranges(db: &Connection, id: &str) -> rusqlite::Result<Ranges> {
    let mut ranges = Ranges::new();
    let mut statement = db.prepare_cached(AUDIO)?;
    let mut rows = statement.query([id])?;
    while let Some(row) = rows.next()? {
        let (Ok(start), Ok(duration)) = (row.get::<_, u32>(1), row.get::<_, u32>(2)) else {
            continue;
        };
        if !media::audio_length(duration.into(), row.get::<_, u32>(3)? as usize) {
            continue;
        }
        let Some(end) = start.checked_add(duration) else {
            continue;
        };
        let Ok(track) = row.get_ref(0)?.as_str() else {
            continue;
        };
        let spans = match ranges.get_mut(track) {
            Some(spans) => spans,
            None => ranges.entry(track.to_owned()).or_default(),
        };
        if let Some(last) = spans.last_mut()
            && last[1] >= start
        {
            last[1] = last[1].max(end);
        } else {
            spans.push([start, end]);
        }
    }
    Ok(ranges)
}

pub(super) fn remember(meta: &Value, summary: &mut Value, limit: usize) {
    if let Some(object) = summary.as_object_mut() {
        object.remove(EXPECTED);
    }
    if meta["status"] == "complete" && meta["ranges"].is_object() {
        let expected = json!({"you":meta["ranges"]["you"],"partner":meta["ranges"]["partner"]});
        let added = EXPECTED.len() + 4 + expected.to_string().len();
        if summary.to_string().len() + added <= limit {
            summary[EXPECTED] = expected;
        }
    }
}

fn missing(expected: &Value, available: &Ranges) -> bool {
    for track in TRACKS {
        if expected[track].is_null() {
            continue;
        }
        let Ok(expected) = Vec::<[u32; 2]>::deserialize(&expected[track]) else {
            return true;
        };
        let spans = available.get(track).map(Vec::as_slice).unwrap_or_default();
        let mut parts = spans.iter().copied().peekable();
        for [start, end] in expected {
            let mut through = start;
            while let Some(&[a, b]) = parts.peek() {
                // The journal allows a one millisecond rounding gap.
                if a > through.saturating_add(1) || through >= end {
                    break;
                }
                through = through.max(b);
                if b > end {
                    break;
                }
                parts.next();
            }
            if end <= start || end > through.saturating_add(1) {
                return true;
            }
        }
    }
    false
}

pub(super) fn check(db: &Connection, summary: &mut Value) -> rusqlite::Result<()> {
    let cached = summary.as_object_mut().and_then(|o| o.remove(EXPECTED));
    if summary["status"] != "complete" {
        return Ok(());
    }
    let Some(id) = summary["id"].as_str() else {
        return Ok(());
    };
    let expected = match cached {
        Some(expected) => expected,
        None => {
            // Older and heavily fragmented sessions keep the range list in metadata only.
            let source: Option<String> = db
                .prepare_cached(
                    "SELECT CASE WHEN json_valid(meta) THEN meta->'ranges' END
                     FROM archive_calls WHERE id=?1",
                )?
                .query_row([id], |row| row.get(0))?;
            let Some(source) = source else {
                return Ok(());
            };
            serde_json::from_str(&source).unwrap_or_default()
        }
    };
    if expected.is_null() {
        return Ok(());
    }
    if !expected.is_object() || missing(&expected, &ranges(db, id)?) {
        summary["status"] = json!("partial");
        if summary["result"]["state"] == "complete" {
            summary["result"]["state"] = json!("partial");
        }
        if let Some(object) = summary.as_object_mut() {
            for key in [
                "goal",
                "goalAt",
                "clarity",
                "clarityAt",
                "delivery",
                "excerpts",
            ] {
                object.remove(key);
            }
        }
    }
    Ok(())
}
