use super::*;
use std::{
    pin::pin,
    task::{Context, Waker},
};

fn scalar(db: &History, sql: &str) -> i64 {
    db.0.query_row(sql, [], |r| r.get(0)).unwrap()
}

#[test]
fn trim_requires_confirmation_and_stale_batches_cannot_restore_the_track() {
    let dir = tempfile::tempdir().unwrap();
    let mut db = History::open(dir.path()).unwrap();
    let id = "trim-example";
    create(&db, id, None);
    db.append(
        id,
        vec![
            audio("you", 0, 100),
            audio("partner", 0, 100),
            frame(0),
            audio("retry-first", 0, 20),
            audio("retry-other", 0, 20),
        ],
    )
    .unwrap();
    assert!(db.trim(id, "camera", false).is_err());
    for track in ["you", "partner", "unknown", "retry-"] {
        assert!(db.trim(id, track, true).is_err());
    }
    assert_eq!(db.media(id, 0, 100, None).unwrap().len(), 5);
    let mut cancelled = pin!(deleted(id, true));
    db.trim(id, "camera", true).unwrap();
    assert!(
        cancelled
            .as_mut()
            .poll(&mut Context::from_waker(Waker::noop()))
            .is_ready()
    );
    db.trim(id, "retry-first", true).unwrap();
    drop(db);
    let mut db = History::open(dir.path()).unwrap();
    let meta = db.open_call(id).unwrap();
    assert_eq!(meta["trimmedTracks"], json!(["camera", "retry-first"]));
    assert_eq!(meta["recoveredCameraMs"], json!([]));
    assert!(
        db.append(id, vec![audio("partner", 100, 20), frame(100)])
            .is_err()
    );
    assert!(db.append(id, vec![audio("retry-first", 0, 20)]).is_err());
    let remaining = db.media(id, 0, 200, None).unwrap();
    let names: Vec<_> = remaining.iter().map(|c| c.track.as_str()).collect();
    assert_eq!(names, ["partner", "retry-other", "you"]);
    db.remove_call(id, true).unwrap();
    assert_eq!(scalar(&db, "SELECT count(*) FROM archive_trimmed"), 0);
}

#[test]
fn removing_a_call_is_atomic_across_linked_retries_and_rejects_late_writes() {
    let dir = tempfile::tempdir().unwrap();
    let mut db = History::open(dir.path()).unwrap();
    for (id, parent) in [
        ("a", None),
        ("a-1", Some("a")),
        ("a-2", Some("a-1")),
        ("other", None),
    ] {
        create(&db, id, parent);
        db.append(id, vec![audio("you", 0, 40), frame(10)]).unwrap();
    }
    assert!(db.remove_call("a", false).is_err());
    db.0.execute_batch(
        "CREATE TRIGGER block_child BEFORE DELETE ON archive_calls WHEN old.id='a-2'
         BEGIN SELECT raise(ABORT,'failed child'); END;",
    )
    .unwrap();
    assert_eq!(db.remove_call("a", true), Err(STORAGE));
    assert_eq!(db.calls().unwrap().len(), 4);
    assert_eq!(scalar(&db, "SELECT count(*) FROM archive_chunks"), 8);
    assert_eq!(scalar(&db, "SELECT count(*) FROM archive_deleted"), 0);
    db.0.execute("DROP TRIGGER block_child", []).unwrap();
    let mut cancelled = pin!(deleted("a-2", false));
    let mut stale = History::open(dir.path()).unwrap();
    let mut deleted = db.remove_call("a", true).unwrap();
    deleted.sort();
    assert_eq!(deleted, ["a", "a-1", "a-2"]);
    assert!(
        cancelled
            .as_mut()
            .poll(&mut Context::from_waker(Waker::noop()))
            .is_ready()
    );
    for id in ["a", "a-1", "a-2"] {
        let document = call(id, None);
        assert!(stale.open_call(id).is_err());
        assert!(stale.media(id, 0, 10, None).is_err());
        assert!(stale.append(id, vec![frame(0)]).is_err());
        assert!(
            stale
                .update_call(id, document.clone(), document.clone())
                .is_err()
        );
        assert!(stale.create_call(id, document.clone(), document).is_err());
    }
    let retry = call("late-retry", Some("a"));
    assert!(
        stale
            .create_call("late-retry", retry.clone(), retry)
            .is_err()
    );
    assert_eq!(scalar(&db, "SELECT count(*) FROM archive_chunks"), 2);
    assert_eq!(db.calls().unwrap()[0]["id"], "other");
}

#[test]
fn clear_both_generations_together_without_changing_usage() {
    let dir = tempfile::tempdir().unwrap();
    let mut db = History::open(dir.path()).unwrap();
    db.0.execute_batch(
        "CREATE TABLE usage(id INTEGER PRIMARY KEY, metrics TEXT);
         INSERT INTO usage(metrics) VALUES('usage');
         INSERT INTO sessions(summary,interrupted) VALUES('{}',0);
         CREATE TRIGGER block_clear BEFORE DELETE ON sessions
         BEGIN SELECT raise(ABORT,'legacy failed'); END;",
    )
    .unwrap();
    create(&db, "clear-test", None);
    db.append("clear-test", vec![frame(1)]).unwrap();
    assert!(db.clear_calls(false).is_err());
    assert_eq!(db.clear_calls(true), Err(STORAGE));
    assert_eq!(db.list().unwrap().len(), 1);
    assert_eq!(db.calls().unwrap().len(), 1);
    assert_eq!(scalar(&db, "SELECT count(*) FROM archive_chunks"), 1);
    db.0.execute("DROP TRIGGER block_clear", []).unwrap();
    db.clear_calls(true).unwrap();
    drop(db);
    let db = History::open(dir.path()).unwrap();
    assert!(db.list().unwrap().is_empty());
    assert!(db.calls().unwrap().is_empty());
    assert_eq!(scalar(&db, "SELECT count(*) FROM archive_chunks"), 0);
    assert_eq!(
        scalar(&db, "SELECT count(*) FROM usage WHERE metrics='usage'"),
        1
    );
    let call = call("clear-test", None);
    assert!(db.create_call("clear-test", call.clone(), call).is_err());
}

#[test]
fn trim_removes_camera_and_retry_metadata_even_when_updates_race_with_it() {
    let dir = tempfile::tempdir().unwrap();
    let mut db = History::open(dir.path()).unwrap();
    let mut other = History::open(dir.path()).unwrap();
    let id = "trim-metadata";
    let mut meta = call(id, None);
    meta["video"] = json!(true);
    meta["reviewVideo"] = json!(true);
    meta["ranges"] = json!({"camera": [[0, 151]], "you":[[0,200]]});
    meta["review"] = json!({"video": true, "videoFrames":[1,76,150],
        "findings":[{"kind":"movement"},{"kind":"success"}]});
    meta["previousReview"] = json!({"video": true, "videoFrames":[5,85,125],
        "findings":[{"kind":"repeat"},{"kind":"movement"}]});
    meta["decisions"] =
        json!({"t1-movement-0-151":{"state":"keep"},"t1-repeat-0-200":{"state":"keep"}});
    meta["gaps"] = json!([{"track":"camera"},{"track":"you"}]);
    meta["takes"] = json!([{"track":"retry-first"},{"track":"retry-next"}]);
    let mut summary = call(id, None);
    summary["video"] = json!(true);
    summary["kept"] = json!({"kind":"movement","atMs":4});
    summary["difficult"] = json!({"kind":"movement","atMs":5});
    db.create_call(id, meta.clone(), summary.clone()).unwrap();
    db.trim(id, "camera", true).unwrap();
    db.trim(id, "retry-first", true).unwrap();

    let check = |db: &mut History| {
        let stored = db.open_call(id).unwrap();
        assert_eq!(stored["video"], false);
        assert_eq!(stored["reviewVideo"], false);
        assert_eq!(stored["ranges"], json!({"camera":[],"you":[[0,200]]}));
        assert_eq!(
            stored["review"],
            json!({"video":false,"videoFrames":[],"findings":[{"kind":"success"}]})
        );
        assert_eq!(
            stored["previousReview"],
            json!({"video":false,"videoFrames":[],"findings":[{"kind":"repeat"}]})
        );
        assert_eq!(
            stored["decisions"],
            json!({"t1-repeat-0-200":{"state":"keep"}})
        );
        assert_eq!(stored["gaps"], json!([{"track":"you"}]));
        assert_eq!(stored["takes"], json!([{"track":"retry-next"}]));
        let rows = db.calls().unwrap();
        assert_eq!(rows[0]["video"], false);
        assert!(rows[0].get("kept").is_none());
        assert!(rows[0].get("difficult").is_none());
    };
    check(&mut db);
    other.update_call(id, meta, summary).unwrap();
    check(&mut db);
}
