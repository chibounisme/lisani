use super::*;
use serde_json::json;

mod links;

fn metrics(kind: Kind) -> Metrics {
    Metrics {
        model: "gpt-realtime-2.1".into(),
        kind,
        duration_ms: 0,
        cost_usd: None,
        tokens: None,
        metering: None,
        active_ms: None,
        video_ms: None,
        answers: None,
    }
}

#[test]
fn groups_replies_until_the_next_partner_and_retains_missing_estimates() {
    let dir = tempfile::tempdir().unwrap();
    let mut db = History::open(dir.path()).unwrap();
    assert!(db.list_usage().unwrap().is_empty());
    let opening = db
        .record_usage(None, metrics(Kind::Opening), || Ok(()))
        .unwrap();
    let answer = Metrics {
        duration_ms: 42_000,
        cost_usd: Some(0.00003),
        tokens: Some(Tokens {
            input: 91,
            output: 70,
            cached: 8,
            audio_input: 32,
            audio_output: 12,
            cache_write: None,
        }),
        ..metrics(Kind::Answer)
    };
    assert_eq!(
        db.record_usage(Some(opening), answer, || Ok(())),
        Ok(opening)
    );
    db.record_usage(Some(opening), metrics(Kind::Feedback), || Ok(()))
        .unwrap();
    drop(db);

    let mut db = History::open(dir.path()).unwrap();
    let test = db
        .record_usage(None, metrics(Kind::Test), || Ok(()))
        .unwrap();
    let next = db
        .record_usage(None, metrics(Kind::Opening), || Ok(()))
        .unwrap();
    let rows = db.list_usage().unwrap();
    let sessions: Vec<_> = rows.iter().map(|row| row.session_id).collect();
    assert_eq!(sessions, [next, test, opening, opening, opening]);
    assert!(next > test && test > opening);
    let json = serde_json::to_value(&rows).unwrap();
    assert_eq!(json[1]["kind"], "test");
    assert_eq!(json[2]["kind"], "feedback");
    assert_eq!(json[4]["kind"], "opening");
    assert_eq!(json[4]["tokens"], json!(null));
    assert_eq!(json[4]["costUsd"], json!(null));
    assert!(rows[3].created_ms > 0);
    assert_eq!(
        json[3],
        json!({
            "id":rows[3].id, "createdMs":rows[3].created_ms, "sessionId":opening,
            "kind":"answer", "durationMs":42000, "model":"gpt-realtime-2.1",
            "costUsd":0.00003,
            "tokens":{"input":91,"output":70,"cached":8,"audioInput":32,"audioOutput":12}
        })
    );
}

#[test]
fn previous_live_voice_tests_remain_readable() {
    let dir = tempfile::tempdir().unwrap();
    let mut db = History::open(dir.path()).unwrap();
    let sample = Metrics {
        model: MODEL.into(),
        active_ms: Some(2_000),
        video_ms: Some(0),
        answers: Some(0),
        cost_usd: Some(0.0125),
        ..metrics(Kind::Test)
    };
    db.record_usage(None, sample, || Ok(())).unwrap();
    let rows = db.list_usage().unwrap();
    assert!(matches!(rows[0].metrics.kind, Kind::Test));
    assert_eq!(rows[0].metrics.cost_usd, Some(0.0125));
}

#[test]
fn late_replies_roll_back_and_clearing_usage_preserves_practice() {
    let dir = tempfile::tempdir().unwrap();
    let mut db = History::open(dir.path()).unwrap();
    let studio = studio::SharedStudio::default();
    let id = db
        .record_usage(None, metrics(Kind::Opening), || Ok(()))
        .unwrap();
    let late = db.record_usage(Some(id), metrics(Kind::Answer), || Err("closed"));
    assert_eq!(late, Err("closed"));
    assert_eq!(db.list_usage().unwrap().len(), 1);
    db.remove(None).unwrap();
    assert_eq!(db.list_usage().unwrap()[0].session_id, id);

    db.0.execute(
        "INSERT INTO sessions(summary,interrupted) VALUES('{}',0)",
        [],
    )
    .unwrap();
    db.clear_usage(&studio).unwrap();
    drop(db);

    let mut db = History::open(dir.path()).unwrap();
    assert_eq!(db.list().unwrap().len(), 1);
    assert!(db.list_usage().unwrap().is_empty());
    assert!(
        db.record_usage(None, metrics(Kind::Test), || Ok(()))
            .unwrap()
            > id
    );
}

#[test]
fn malformed_metrics_can_be_cleared_without_trusting_unexpected_fields() {
    let dir = tempfile::tempdir().unwrap();
    let mut db = History::open(dir.path()).unwrap();
    for path in ["$.transcript", "$.tokens.note"] {
        let row = Metrics {
            tokens: Some(Tokens::default()),
            ..metrics(Kind::Opening)
        };
        db.record_usage(None, row, || Ok(())).unwrap();
        db.0.execute("UPDATE usage SET metrics=json_set(metrics,?1,'')", [path])
            .unwrap();
        assert!(db.list_usage().is_err());
        db.clear_usage(&studio::SharedStudio::default()).unwrap();
        assert!(db.list_usage().unwrap().is_empty());
    }
}

#[test]
fn rejects_corrupt_totals_and_timestamps_before_display() {
    let dir = tempfile::tempdir().unwrap();
    let mut db = History::open(dir.path()).unwrap();
    let row = Metrics {
        tokens: Some(Tokens {
            input: 30,
            output: 10,
            cached: 28,
            audio_input: 12,
            audio_output: 10,
            cache_write: None,
        }),
        cost_usd: Some(0.0),
        ..metrics(Kind::Opening)
    };
    db.record_usage(None, row, || Ok(())).unwrap();
    let valid = serde_json::to_value(&db.list_usage().unwrap()[0].metrics).unwrap();
    for (path, value) in [
        ("/costUsd", json!(-0.01)),
        ("/durationMs", json!(120001)),
        ("/tokens/cached", json!(31)),
        ("/tokens/audioInput", json!(31)),
        ("/tokens/audioOutput", json!(11)),
    ] {
        let mut invalid = valid.clone();
        *invalid.pointer_mut(path).unwrap() = value;
        db.0.execute("UPDATE usage SET metrics=?1", [invalid.to_string()])
            .unwrap();
        assert!(db.list_usage().is_err(), "invalid {path}");
    }
    for date in [-1, i64::MAX] {
        db.0.execute(
            "UPDATE usage SET metrics=?1, created_ms=?2",
            params![valid.to_string(), date],
        )
        .unwrap();
        assert!(db.list_usage().is_err(), "invalid date {date}");
    }
    db.0.execute("UPDATE usage SET created_ms=1, session_id=id+1", [])
        .unwrap();
    assert!(db.list_usage().is_err());
    db.0.execute("UPDATE usage SET session_id=NULL, id=?1", [1_i64 << 53])
        .unwrap();
    assert!(db.list_usage().is_err());
}

#[test]
fn updates_one_live_row_and_never_restores_cleared_usage() {
    let dir = tempfile::tempdir().unwrap();
    let mut db = History::open(dir.path()).unwrap();
    let live = || Metrics {
        model: MODEL.into(),
        cost_usd: Some(0.15),
        duration_ms: 150_000,
        active_ms: Some(180_000),
        video_ms: Some(0),
        answers: Some(2),
        ..metrics(Kind::Live)
    };
    let id = db.record_usage(None, live(), || Ok(())).unwrap();
    db.finish_usage(
        id,
        Metrics {
            video_ms: Some(90_000),
            cost_usd: Some(0.18),
            ..live()
        },
    )
    .unwrap();
    let entries = db.list_usage().unwrap();
    assert_eq!(entries.len(), 1);
    assert_eq!(entries[0].metrics.cost_usd, Some(0.18));
    assert_eq!(entries[0].metrics.video_ms, Some(90_000));
    db.finish_usage(
        id,
        Metrics {
            video_ms: Some(180_001),
            ..live()
        },
    )
    .unwrap();
    assert!(db.list_usage().is_err());
    db.clear_usage(&studio::SharedStudio::default()).unwrap();
    db.finish_usage(id, live()).unwrap();
    assert!(db.list_usage().unwrap().is_empty());
}
