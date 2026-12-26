use super::{CORRUPT, History, INVALID, STORAGE, coverage, media, trim, valid_id};
use rusqlite::{Row, TransactionBehavior, params};
use serde::Deserialize;
use serde_json::{Value, json};

#[derive(Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
struct Header<'a> {
    id: &'a str,
    created_ms: i64,
    duration_ms: u64,
    status: &'a str,
    #[serde(borrow)]
    parent_id: Option<&'a str>,
}

struct Record {
    created_ms: i64,
    parent: Option<String>,
    meta: String,
    summary: String,
}

fn encode(mut value: Value, limit: usize) -> Result<String, &'static str> {
    let object = value.as_object_mut().ok_or(INVALID)?;
    for key in [
        "metadataUnavailable",
        "recoveredDurationMs",
        "recoveredRanges",
        "recoveredCameraMs",
        "trimmedTracks",
    ] {
        object.remove(key);
    }
    let json = serde_json::to_string(&value).map_err(|_| INVALID)?;
    if json.len() > limit {
        return Err(INVALID);
    }
    Ok(json)
}

impl Record {
    fn new(id: &str, meta: Value, mut summary: Value) -> Result<Self, &'static str> {
        let header = Header::deserialize(&meta).map_err(|_| INVALID)?;
        if !valid_id(id)
            || header.id != id
            || header != Header::deserialize(&summary).map_err(|_| INVALID)?
            || header.parent_id.is_some_and(|p| p == id || !valid_id(p))
            || !(0..253_402_300_800_000).contains(&header.created_ms)
            || header.duration_ms > u64::from(u32::MAX)
            || !(1..=64).contains(&header.status.len())
            || !header
                .status
                .bytes()
                .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_'))
        {
            return Err(INVALID);
        }
        const SUMMARY_LIMIT: usize = 64 * 1024;
        coverage::remember(&meta, &mut summary, SUMMARY_LIMIT);
        Ok(Self {
            created_ms: header.created_ms,
            parent: header.parent_id.map(String::from),
            meta: encode(meta, 8 * 1024 * 1024)?,
            summary: encode(summary, SUMMARY_LIMIT)?,
        })
    }
}

// Recovery follows committed media. A short solo retry has its own clock.
const END: &str = "coalesce((SELECT at_ms + max(duration_ms,1) FROM archive_chunks
    WHERE call_id=c.id AND track IN ('you','partner','camera')
      AND at_ms>=0 AND duration_ms BETWEEN 0 AND 120000
      AND at_ms + max(duration_ms,1) BETWEEN 1 AND 4294967295
    ORDER BY at_ms + max(duration_ms,1) DESC LIMIT 1),0)";

fn read(row: &Row<'_>) -> rusqlite::Result<Value> {
    let id: String = row.get(0)?;
    let created: i64 = row.get(1)?;
    let parent: Option<String> = row.get(2)?;
    let end: u32 = row.get(3)?;
    let mut value = row
        .get_ref(4)?
        .as_str()
        .ok()
        .and_then(|text| serde_json::from_str::<Value>(text).ok())
        .filter(|v| {
            v.is_object()
                && Header::deserialize(v).is_ok_and(|h| {
                    h.id == id && h.created_ms == created && h.parent_id == parent.as_deref()
                })
        })
        .unwrap_or_else(|| {
            json!({
                "id": id, "createdMs": created, "parentId": parent, "durationMs": end,
                "status": "interrupted", "metadataUnavailable": true
            })
        });
    value["recoveredDurationMs"] = end.into();
    Ok(value)
}

impl History {
    pub(super) fn create_call(
        &self,
        id: &str,
        meta: Value,
        summary: Value,
    ) -> Result<(), &'static str> {
        let record = Record::new(id, meta, summary)?;
        let created = self
            .0
            .execute(
                "INSERT INTO archive_calls(id,created_ms,parent_id,meta,summary)
             SELECT ?1,?2,?3,?4,?5 WHERE NOT EXISTS(SELECT 1 FROM archive_deleted WHERE id=?1)
             AND (?3 IS NULL OR EXISTS(SELECT 1 FROM archive_calls WHERE id=?3))
             ON CONFLICT(id) DO NOTHING",
                params![
                    id,
                    record.created_ms,
                    record.parent,
                    record.meta,
                    record.summary
                ],
            )
            .map_err(|_| STORAGE)?;
        (created == 1).then_some(()).ok_or(INVALID)
    }

    pub(super) fn update_call(
        &mut self,
        id: &str,
        mut meta: Value,
        mut summary: Value,
    ) -> Result<(), &'static str> {
        let tx = self
            .0
            .transaction_with_behavior(TransactionBehavior::Immediate)
            .map_err(|_| STORAGE)?;
        let tracks = trim::tracks(&tx, id)?;
        trim::redact(&mut meta, &tracks);
        trim::redact(&mut summary, &tracks);
        let record = Record::new(id, meta, summary)?;
        let changed = tx.execute(
            "UPDATE archive_calls SET meta=?4,summary=?5 WHERE id=?1 AND created_ms=?2 AND parent_id IS ?3",
            params![id, record.created_ms, record.parent, record.meta, record.summary],
        ).map_err(|_| STORAGE)?;
        (changed == 1).then_some(()).ok_or(CORRUPT)?;
        tx.commit().map_err(|_| STORAGE)
    }

    pub(super) fn calls(&self) -> Result<Vec<Value>, &'static str> {
        self.0.prepare(&format!(
            "SELECT id,created_ms,parent_id,{END},summary FROM archive_calls c ORDER BY created_ms DESC,rowid DESC"
        )).and_then(|mut statement| statement.query_map([], |row| {
            let mut summary = read(row)?;
            coverage::check(&self.0, &mut summary)?;
            Ok(summary)
        })?.collect())
            .map_err(|_| STORAGE)
    }

    pub(super) fn open_call(&mut self, id: &str) -> Result<Value, &'static str> {
        if !valid_id(id) {
            return Err(INVALID);
        }
        let tx = self.0.transaction().map_err(|_| STORAGE)?;
        let mut value = tx
            .query_row(
                &format!(
                    "SELECT id,created_ms,parent_id,{END},meta FROM archive_calls c WHERE id=?1"
                ),
                [id],
                read,
            )
            .map_err(|_| CORRUPT)?;
        value["recoveredRanges"] = json!(coverage::ranges(&tx, id).map_err(|_| STORAGE)?);
        let camera: Vec<u32> = tx
            .prepare(
                "SELECT at_ms FROM archive_chunks WHERE call_id=?1 AND track='camera'
                         AND at_ms BETWEEN 0 AND 4294967294 AND length(data) BETWEEN 5 AND ?2
                         ORDER BY at_ms",
            )
            .and_then(|mut statement| {
                statement
                    .query_map(params![id, media::MAX_JPEG as u32], |row| row.get(0))?
                    .collect()
            })
            .map_err(|_| STORAGE)?;
        value["recoveredCameraMs"] = json!(camera);
        value["trimmedTracks"] = json!(trim::tracks(&tx, id)?);
        tx.commit().map_err(|_| STORAGE)?;
        Ok(value)
    }
}
