use super::*;

fn save(db: &mut History, id: &str) {
    create(db, id, None);
    db.append(
        id,
        vec![
            audio("you", 0, 100),
            audio("you", 101, 99),
            audio("you", 200, 100),
            audio("partner", 50, 100),
            audio("partner", 150, 100),
            audio("partner", 350, 100),
            audio("retry-first", 0, 500),
            frame(450),
        ],
    )
    .unwrap();
    let mut summary = call(id, None);
    summary["status"] = json!("complete");
    summary["durationMs"] = json!(451);
    summary["goal"] = json!("yes");
    summary["clarityAt"] = json!(50);
    summary["delivery"] = json!({"atMs":150});
    summary["excerpts"] = json!({"goal":"موعد الخميس"});
    summary["result"] = json!({"state":"complete"});
    let mut meta = summary.clone();
    meta["ranges"] = json!({"you":[[0,300]],"partner":[[50,250],[350,450]],"camera":[[450,451]]});
    db.update_call(id, meta, summary).unwrap();
}

#[test]
fn listing_drops_incomplete_outcomes_even_when_the_final_chunk_is_present() {
    let dir = tempfile::tempdir().unwrap();
    let mut db = History::open(dir.path()).unwrap();
    save(&mut db, "healthy");
    save(&mut db, "broken");
    db.trim("healthy", "camera", true).unwrap();
    db.trim("healthy", "retry-first", true).unwrap();
    db.0.execute(
        "DELETE FROM archive_chunks WHERE call_id='broken' AND track='you' AND at_ms=101",
        [],
    )
    .unwrap();
    let rows = db.calls().unwrap();
    assert_eq!(rows[1]["status"], "complete");
    assert_eq!(rows[1]["goal"], "yes");
    assert_eq!(rows[0]["id"], "broken");
    assert_eq!(rows[0]["recoveredDurationMs"], 451);
    assert_eq!(rows[0]["status"], "partial");
    assert_eq!(rows[0]["result"]["state"], "partial");
    for key in ["goal", "clarityAt", "delivery", "excerpts"] {
        assert!(rows[0].get(key).is_none());
    }
    assert!(rows.iter().all(|r| r.get("_voiceCoverage").is_none()));
    let call = db.open_call("broken").unwrap();
    assert_eq!(
        call["recoveredRanges"]["you"],
        json!([[0, 100], [200, 300]])
    );
    assert_eq!(call["ranges"]["you"], json!([[0, 300]]));
    db.append("broken", vec![audio("you", 101, 99)]).unwrap();
    assert_eq!(db.calls().unwrap()[0]["status"], "complete");
}

#[test]
fn listing_checks_old_records_without_rebuilding_their_index_on_open() {
    let dir = tempfile::tempdir().unwrap();
    let mut db = History::open(dir.path()).unwrap();
    save(&mut db, "old");
    db.0.execute_batch(
        "UPDATE archive_calls SET summary=json_remove(summary, '$._voiceCoverage');
         DROP INDEX archive_time;
         CREATE INDEX archive_time ON archive_chunks(call_id,at_ms,track,duration_ms);",
    )
    .unwrap();
    let schema = |db: &History| {
        db.0.query_row("PRAGMA schema_version", [], |r| r.get::<_, i64>(0))
            .unwrap()
    };
    let before = schema(&db);
    drop(db);
    let mut db = History::open(dir.path()).unwrap();
    assert_eq!(schema(&db), before);
    assert_eq!(db.calls().unwrap()[0]["goal"], "yes");
    db.0.execute(
        "UPDATE archive_chunks SET data=x'00' WHERE track='partner' AND at_ms=150",
        [],
    )
    .unwrap();
    assert_eq!(db.calls().unwrap()[0]["status"], "partial");
    let call = db.open_call("old").unwrap();
    assert_eq!(
        call["recoveredRanges"]["partner"],
        json!([[50, 150], [350, 450]])
    );
    assert_eq!(db.media("old", 0, 450, Some("partner")).unwrap().len(), 2);
}

#[test]
fn listing_reads_the_time_index_without_loading_recordings() {
    let dir = tempfile::tempdir().unwrap();
    let db = History::open(dir.path()).unwrap();
    let plan: String =
        db.0.query_row(
            &format!("EXPLAIN QUERY PLAN {}", coverage::AUDIO),
            ["id"],
            |r| r.get(3),
        )
        .unwrap();
    assert!(plan.contains("COVERING INDEX archive_time"), "{plan}");
}

#[test]
fn very_fragmented_sessions_stay_readable_without_truncating_expected_intervals() {
    let dir = tempfile::tempdir().unwrap();
    let db = History::open(dir.path()).unwrap();
    let mut summary = call("fragmented", None);
    summary["status"] = json!("complete");
    summary["durationMs"] = json!(120_000);
    let mut meta = summary.clone();
    let spans: Vec<_> = (100_000..120_000).step_by(4).map(|a| [a, a + 2]).collect();
    meta["ranges"] = json!({"you": spans, "partner": []});
    summary["_voiceCoverage"] = json!({"you": [], "partner": []});
    db.create_call("fragmented", meta, summary).unwrap();
    assert_eq!(db.calls().unwrap()[0]["status"], "partial");
    db.0.execute(
        "UPDATE archive_calls SET meta=json_set(meta,'$.ranges',42)",
        [],
    )
    .unwrap();
    assert_eq!(db.calls().unwrap()[0]["status"], "partial");
}
