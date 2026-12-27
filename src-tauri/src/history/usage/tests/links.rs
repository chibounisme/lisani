use super::*;

fn live(kind: Kind) -> Metrics {
    Metrics {
        model: MODEL.into(),
        active_ms: Some(2_000),
        video_ms: Some(0),
        answers: Some(0),
        cost_usd: Some(0.0125),
        ..metrics(kind)
    }
}

fn call(id: &str, usage: i64, status: &str) -> serde_json::Value {
    json!({
        "id": id, "version": 1, "createdMs": 100, "durationMs": 2000,
        "status": status, "usageId": usage, "title": "Private conversation"
    })
}

fn save(db: &History, id: &str, usage: i64, status: &str) {
    db.0.execute(
        "INSERT INTO archive_calls(id,created_ms,meta,summary) VALUES(?1,100,?2,'{}')",
        params![id, call(id, usage, status).to_string()],
    )
    .unwrap();
}

#[test]
fn only_saved_live_roots_link_and_deleting_history_preserves_all_charges() {
    let dir = tempfile::tempdir().unwrap();
    let mut db = History::open(dir.path()).unwrap();
    let review = || Metrics {
        model: "gpt-6-luna".into(),
        ..metrics(Kind::Review)
    };
    let root = db.record_usage(None, live(Kind::Live), || Ok(())).unwrap();
    db.record_usage(Some(root), review(), || Ok(())).unwrap();
    db.record_usage(None, review(), || Ok(())).unwrap();
    db.record_usage(None, live(Kind::Test), || Ok(())).unwrap();
    db.record_usage(Some(root), live(Kind::Live), || Ok(()))
        .unwrap();
    let before = serde_json::to_value(db.list_usage().unwrap()).unwrap();
    for (index, row) in before.as_array().unwrap().iter().enumerate() {
        save(
            &db,
            &format!("call-{index}"),
            row["id"].as_i64().unwrap(),
            "complete",
        );
    }
    let mut linked = before.clone();
    linked[4]["callId"] = json!("call-4");
    assert_eq!(
        serde_json::to_value(db.list_usage().unwrap()).unwrap(),
        linked
    );
    db.0.execute("DELETE FROM archive_calls WHERE id='call-4'", [])
        .unwrap();
    drop(db);
    let db = History::open(dir.path()).unwrap();
    assert_eq!(
        serde_json::to_value(db.list_usage().unwrap()).unwrap(),
        before
    );
}

#[test]
fn ambiguous_and_damaged_records_do_not_hide_other_partial_calls() {
    let dir = tempfile::tempdir().unwrap();
    let mut db = History::open(dir.path()).unwrap();
    let root = db.record_usage(None, live(Kind::Live), || Ok(())).unwrap();
    let other = db.record_usage(None, live(Kind::Live), || Ok(())).unwrap();
    save(&db, "partial", other, "partial");
    save(&db, "first", root, "complete");
    save(&db, "second", root, "partial");
    save(&db, "damaged", root, "complete");
    db.0.execute("UPDATE archive_calls SET meta='{' WHERE id='damaged'", [])
        .unwrap();
    let check = || {
        let rows = db.list_usage().unwrap();
        assert_eq!(rows[0].call_id.as_deref(), Some("partial"));
        assert!(rows[1].call_id.is_none());
    };
    check();
    db.0.execute("DELETE FROM archive_calls WHERE id='second'", [])
        .unwrap();
    assert_eq!(
        db.list_usage().unwrap()[1].call_id.as_deref(),
        Some("first")
    );
    for (field, value) in [
        ("usageId", json!(true)),
        ("usageId", json!("1")),
        ("usageId", json!(1.0)),
        ("usageId", json!(null)),
        ("id", json!("wrong")),
        ("createdMs", json!(200)),
        ("durationMs", json!(-1)),
        ("parentId", json!("parent")),
        ("version", json!(2)),
        ("status", json!("live")),
    ] {
        let mut meta = call("first", root, "complete");
        meta[field] = value;
        db.0.execute(
            "UPDATE archive_calls SET meta=?1 WHERE id='first'",
            [meta.to_string()],
        )
        .unwrap();
        check();
    }
    save(&db, "bad/id", root, "complete");
    check();
}

#[test]
fn missing_archive_does_not_block_usage() {
    let dir = tempfile::tempdir().unwrap();
    let mut db = History::open(dir.path()).unwrap();
    db.record_usage(None, live(Kind::Live), || Ok(())).unwrap();
    db.0.execute("DROP TABLE archive_calls", []).unwrap();
    let rows = db.list_usage().unwrap();
    assert_eq!(rows[0].metrics.cost_usd, Some(0.0125));
    assert!(
        serde_json::to_value(&rows[0])
            .unwrap()
            .get("callId")
            .is_none()
    );
}
