use super::STORAGE;
use rusqlite::{Connection, params};
use serde_json::{Value, json};

pub(super) fn tracks(db: &Connection, id: &str) -> Result<Vec<String>, &'static str> {
    db.prepare("SELECT track FROM archive_trimmed WHERE call_id=?1 ORDER BY track")
        .and_then(|mut statement| statement.query_map([id], |row| row.get(0))?.collect())
        .map_err(|_| STORAGE)
}

pub(super) fn redact(value: &mut Value, tracks: &[String]) {
    if tracks.is_empty() || !value.is_object() {
        return;
    }
    if let Some(takes) = value.get_mut("takes").and_then(Value::as_array_mut) {
        takes.retain(|t| !tracks.iter().any(|track| t["track"] == track.as_str()));
    }
    if !tracks.iter().any(|track| track == "camera") {
        return;
    }
    value["video"] = false.into();
    if value.get("reviewVideo").is_some() {
        value["reviewVideo"] = false.into();
    }
    if let Some(ranges) = value.get_mut("ranges").and_then(Value::as_object_mut) {
        ranges.insert("camera".into(), json!([]));
    }
    if let Some(gaps) = value.get_mut("gaps").and_then(Value::as_array_mut) {
        gaps.retain(|g| g["track"] != "camera");
    }
    for key in ["review", "previousReview"] {
        let Some(review) = value.get_mut(key).and_then(Value::as_object_mut) else {
            continue;
        };
        review.insert("video".into(), false.into());
        review.insert("videoFrames".into(), json!([]));
        if let Some(items) = review.get_mut("findings").and_then(Value::as_array_mut) {
            items.retain(|f| f["kind"] != "movement");
        }
    }
    if let Some(decisions) = value.get_mut("decisions").and_then(Value::as_object_mut) {
        decisions.retain(|id, _| !id.contains("-movement-"));
    }
    for field in ["kept", "difficult"] {
        if value[field]["kind"] == "movement"
            && let Some(obj) = value.as_object_mut()
        {
            obj.remove(field);
        }
    }
}

pub(super) fn scrub(db: &Connection, id: &str) -> Result<(), &'static str> {
    let tracks = tracks(db, id)?;
    let rewrite = |source: String| {
        let Ok(mut value) = serde_json::from_str::<Value>(&source) else {
            return source;
        };
        redact(&mut value, &tracks);
        value.to_string()
    };
    let (meta, summary): (String, String) = db
        .query_row(
            "SELECT meta,summary FROM archive_calls WHERE id=?1",
            [id],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .map_err(|_| STORAGE)?;
    db.execute(
        "UPDATE archive_calls SET meta=?2,summary=?3 WHERE id=?1",
        params![id, rewrite(meta), rewrite(summary)],
    )
    .map_err(|_| STORAGE)?;
    Ok(())
}
