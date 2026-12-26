mod deletion;
mod echo;
mod integrity;
mod migration;
mod stream;

use super::*;
use base64::{Engine, engine::general_purpose::STANDARD};
use serde_json::json;

fn call(id: &str, parent: Option<&str>) -> Value {
    json!({
        "id":id, "createdMs":100, "status":"live", "durationMs":0, "parentId":parent
    })
}

fn create(db: &History, id: &str, parent: Option<&str>) {
    let summary = call(id, parent);
    let mut meta = summary.clone();
    meta["note"] = json!("موعد الخميس");
    db.create_call(id, meta, summary).unwrap();
}

fn audio(track: &str, at_ms: u64, duration_ms: u64) -> Chunk {
    Chunk {
        track: track.into(),
        at_ms,
        duration_ms,
        data: STANDARD.encode(vec![19; 32 * duration_ms as usize]),
    }
}

fn frame(at_ms: u64) -> Chunk {
    Chunk {
        track: "camera".into(),
        at_ms,
        duration_ms: 0,
        data: STANDARD.encode(include_bytes!("../../camera/gray.jpg")),
    }
}

#[test]
fn a_restart_recovers_both_voices_and_exact_holes_before_any_metadata_update() {
    let dir = tempfile::tempdir().unwrap();
    let mut db = History::open(dir.path()).unwrap();
    create(&db, "call-1", None);
    db.append(
        "call-1",
        vec![
            audio("you", 0, 1000),
            audio("partner", 0, 5000),
            frame(0),
            frame(500),
            audio("you", 1000, 1000),
            audio("you", 2500, 500),
            audio("retry-a", 0, 8000),
        ],
    )
    .unwrap();
    drop(db);
    let mut db = History::open(dir.path()).unwrap();
    let list = db.calls().unwrap();
    assert_eq!(list.len(), 1);
    assert_eq!(list[0]["recoveredDurationMs"], 5000);
    assert!(list[0].get("note").is_none());
    let meta = db.open_call("call-1").unwrap();
    assert_eq!(meta["note"], "موعد الخميس");
    assert_eq!(meta["recoveredDurationMs"], 5000);
    assert_eq!(meta["recoveredCameraMs"], json!([0, 500]));
    assert_eq!(
        meta["recoveredRanges"],
        json!({
            "you":[[0,2000],[2500,3000]], "partner":[[0,5000]], "retry-a":[[0,8000]]
        })
    );
    let items = db.media("call-1", 500, 1000, None).unwrap();
    assert_eq!(items.len(), 4);
    assert_eq!(items[0].at_ms, 0);
    assert_eq!(items[3].at_ms, 500);
    assert_eq!(items[3].data, frame(500).data);
    let you = db.media("call-1", 1000, 2500, Some("you")).unwrap();
    assert_eq!(you.len(), 1);
    assert_eq!(you[0].data, audio("you", 1000, 1000).data);
    assert!(
        db.media("call-1", 2000, 2500, Some("you"))
            .unwrap()
            .is_empty()
    );
    assert_eq!(db.media("call-1", 0, 10, Some("camera")).unwrap().len(), 1);
}

#[test]
fn interrupted_writes_and_duplicate_batches_are_atomic() {
    let dir = tempfile::tempdir().unwrap();
    let mut db = History::open(dir.path()).unwrap();
    create(&db, "a", None);
    for _ in 0..2 {
        db.append("a", vec![audio("you", 0, 20), frame(0)]).unwrap();
    }
    let mut conflict = audio("you", 0, 20);
    conflict.data = STANDARD.encode([0; 640]);
    assert!(
        db.append("a", vec![audio("partner", 0, 60), conflict])
            .is_err()
    );
    assert_eq!(db.media("a", 0, 100, None).unwrap().len(), 2);
    let pages: i64 =
        db.0.query_row("PRAGMA page_count", [], |r| r.get(0))
            .unwrap();
    db.0.pragma_update(None, "max_page_count", pages).unwrap();
    assert_eq!(
        db.append("a", vec![audio("you", 20, 20), audio("partner", 0, 4000)]),
        Err(STORAGE)
    );
    drop(db);
    let mut db = History::open(dir.path()).unwrap();
    assert_eq!(db.open_call("a").unwrap()["recoveredDurationMs"], 20);
    assert_eq!(db.media("a", 0, 100, None).unwrap().len(), 2);
    db.append("a", vec![audio("you", 20, 20), audio("partner", 0, 4000)])
        .unwrap();
    assert_eq!(db.calls().unwrap()[0]["recoveredDurationMs"], 4000);
}

#[test]
fn invalid_track_bytes_times_or_limits_reject_the_whole_batch() {
    let dir = tempfile::tempdir().unwrap();
    let mut db = History::open(dir.path()).unwrap();
    create(&db, "test", None);
    let invalid = |data: String| Chunk {
        data,
        ..audio("you", 0, 20)
    };
    for bad in [
        audio("retry-", 0, 20),
        audio("retry-../secret", 0, 20),
        audio("unknown", 40, 20),
        audio("partner", u64::MAX, 20),
        audio("you", 0, 0),
        invalid("bad base64".into()),
        invalid(STANDARD.encode([1; 639])),
        invalid(STANDARD.encode([1; 608])),
        Chunk {
            data: STANDARD.encode([0; 512]),
            ..frame(0)
        },
        Chunk {
            data: STANDARD.encode([0xff, 0xd8, 0, 0xff, 0xd9]),
            ..frame(0)
        },
        Chunk {
            duration_ms: u64::MAX,
            ..frame(0)
        },
    ] {
        assert_eq!(db.append("test", vec![frame(200), bad]), Err(INVALID));
    }
    assert_eq!(db.append("test", vec![]), Err(INVALID));
    assert_eq!(
        db.append("test", (0..257).map(frame).collect()),
        Err(INVALID)
    );
    assert!(db.media("test", 0, 1000, None).unwrap().is_empty());
    assert!(db.media("test", 0, 1000, Some("other")).is_err());
    assert!(db.media("test", 1, 1, None).is_err());
    assert!(db.media("test", 2, 1, None).is_err());
    assert!(db.media("test", 0, u64::MAX, None).is_err());
    db.append("test", vec![invalid(STANDARD.encode([1; 638]))])
        .unwrap();
}

#[test]
fn updates_preserve_identity_and_cannot_forge_media_coverage() {
    let dir = tempfile::tempdir().unwrap();
    let mut db = History::open(dir.path()).unwrap();
    for id in [
        "",
        "-",
        "a/b",
        "with spaces",
        &"a".repeat(97),
        &format!("sk-{}", "x".repeat(18)),
    ] {
        let bad = call(id, None);
        assert!(db.create_call(id, bad.clone(), bad).is_err());
    }
    let id = "test";
    let live = call(id, None);
    let mut complete = live.clone();
    complete["status"] = json!("complete");
    assert!(db.create_call(id, live.clone(), complete.clone()).is_err());
    assert!(db.create_call(id, Value::Null, live.clone()).is_err());
    assert!(db.update_call(id, live.clone(), live.clone()).is_err());
    create(&db, id, None);
    assert!(db.create_call(id, live.clone(), live.clone()).is_err());
    for (key, value) in [
        ("id", json!("other")),
        ("durationMs", json!(-100)),
        ("createdMs", json!(0)),
        ("status", json!("")),
        ("parentId", json!(id)),
        ("parentId", json!("another")),
        ("note", json!("أ".repeat(32_768))),
    ] {
        let mut bad = complete.clone();
        bad[key] = value;
        assert!(db.update_call(id, bad.clone(), bad).is_err());
    }
    let mut meta = complete.clone();
    meta["turns"] = json!([{"text":"خميس","original":"خمس"}]);
    meta["recoveredDurationMs"] = json!(50);
    meta["recoveredRanges"] = json!({"you":[[0,50]]});
    meta["trimmedTracks"] = json!(["camera"]);
    db.update_call(id, meta, complete).unwrap();
    let read = db.open_call(id).unwrap();
    assert_eq!(read["recoveredDurationMs"], 0);
    assert_eq!(read["trimmedTracks"], json!([]));
    assert_eq!(read["recoveredRanges"], json!({}));
    assert_eq!(read["turns"][0]["original"], "خمس");
    assert_eq!(db.calls().unwrap()[0]["status"], "complete");
    assert!(db.calls().unwrap()[0].get("turns").is_none());
}

#[test]
fn malformed_metadata_still_allows_playback_and_removal() {
    let dir = tempfile::tempdir().unwrap();
    let mut db = History::open(dir.path()).unwrap();
    create(&db, "good", None);
    create(&db, "damaged", None);
    db.append("damaged", vec![audio("you", 25, 90)]).unwrap();
    db.0.execute(
        "UPDATE archive_calls SET meta='[]',summary='bad' WHERE id='damaged'",
        [],
    )
    .unwrap();
    let rows = db.calls().unwrap();
    assert_eq!(rows[0]["metadataUnavailable"], true);
    assert_eq!(rows[1]["id"], "good");
    let meta = db.open_call("damaged").unwrap();
    assert_eq!(meta["recoveredDurationMs"], 115);
    assert_eq!(meta["metadataUnavailable"], true);
    assert_eq!(db.media("damaged", 25, 90, Some("you")).unwrap().len(), 1);
    db.remove_call("damaged", true).unwrap();
    assert_eq!(db.calls().unwrap().len(), 1);
}
