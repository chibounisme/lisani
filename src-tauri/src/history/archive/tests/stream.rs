use super::*;

#[test]
fn a_continuous_call_outlasts_one_chunk_and_keeps_both_sides_of_each_boundary() {
    let dir = tempfile::tempdir().unwrap();
    let mut db = History::open(dir.path()).unwrap();
    let id = "continuous";
    create(&db, id, None);
    for batch in 0..15 {
        let mut chunks = Vec::new();
        for offset in 0..50 {
            let start = batch * 10_000 + offset * 200;
            chunks.push(audio("you", start, 200));
            chunks.push(audio("partner", start, 200));
            chunks.push(frame(start));
            chunks.push(frame(start + 100));
        }
        db.append(id, chunks).unwrap();
    }
    drop(db);
    let mut db = History::open(dir.path()).unwrap();
    let record = db.open_call(id).unwrap();
    assert_eq!(record["recoveredDurationMs"], 150_000);
    assert_eq!(record["recoveredCameraMs"].as_array().unwrap().len(), 1_500);
    for track in ["you", "partner"] {
        assert_eq!(record["recoveredRanges"][track], json!([[0, 150_000]]));
        let exact = db.media(id, 120_000, 120_200, Some(track)).unwrap();
        assert_eq!(exact.len(), 1);
        assert_eq!(exact[0].at_ms, 120_000);
        let crossing = db.media(id, 119_999, 120_001, Some(track)).unwrap();
        assert_eq!(crossing.len(), 2);
        assert_eq!(crossing[0].at_ms, 119_800);
        assert_eq!(crossing[1].at_ms, 120_000);
    }
    assert_eq!(db.media(id, 149_999, 150_000, None).unwrap().len(), 2);
}

#[test]
fn damaged_audio_on_one_track_leaves_the_other_tracks_readable() {
    let dir = tempfile::tempdir().unwrap();
    let mut db = History::open(dir.path()).unwrap();
    let id = "damaged-partner";
    create(&db, id, None);
    db.append(
        id,
        vec![audio("you", 0, 100), audio("partner", 0, 100), frame(0)],
    )
    .unwrap();
    db.0.execute(
        "UPDATE archive_chunks SET data=x'00' WHERE track='partner'",
        [],
    )
    .unwrap();
    assert!(matches!(db.media(id, 0, 1, Some("partner")), Err(CORRUPT)));
    assert_eq!(
        db.media(id, 0, 1, Some("camera")).unwrap()[0].data,
        frame(0).data
    );
    assert_eq!(
        db.media(id, 0, 1, Some("you")).unwrap()[0].data,
        audio("you", 0, 100).data
    );
    db.remove_call(id, true).unwrap();
}

#[test]
fn a_corrupt_chunk_never_counts_as_evidence_or_hides_adjacent_audio() {
    let dir = tempfile::tempdir().unwrap();
    let mut db = History::open(dir.path()).unwrap();
    let id = "bad-middle";
    create(&db, id, None);
    db.append(
        id,
        vec![
            audio("you", 0, 80),
            audio("you", 80, 100),
            audio("you", 180, 20),
            frame(10),
            frame(90),
        ],
    )
    .unwrap();
    db.0.execute(
        "UPDATE archive_chunks SET data=x'00' WHERE at_ms IN (80,90)",
        [],
    )
    .unwrap();
    let stored = db.open_call(id).unwrap();
    assert_eq!(
        stored["recoveredRanges"]["you"],
        json!([[0, 80], [180, 200]])
    );
    assert_eq!(stored["recoveredCameraMs"], json!([10]));
    let adjacent = db.media(id, 0, 200, Some("you")).unwrap();
    assert_eq!(
        adjacent.iter().map(|chunk| chunk.at_ms).collect::<Vec<_>>(),
        [0, 180]
    );
    assert!(matches!(db.media(id, 80, 180, Some("you")), Err(CORRUPT)));
    assert_eq!(db.media(id, 0, 200, Some("camera")).unwrap().len(), 1);
}

#[test]
fn invalid_times_cannot_hide_other_calls_or_extend_an_interval_forever() {
    let dir = tempfile::tempdir().unwrap();
    let mut db = History::open(dir.path()).unwrap();
    create(&db, "healthy", None);
    let id = "damaged-time";
    create(&db, id, None);
    db.append(
        id,
        vec![
            audio("you", 0, 80),
            audio("you", 80, 100),
            audio("you", 180, 20),
            frame(10),
        ],
    )
    .unwrap();
    db.0.execute_batch(
        "UPDATE archive_chunks SET duration_ms=4294967296 WHERE at_ms=80;
     UPDATE archive_chunks SET at_ms=-10 WHERE track='camera';",
    )
    .unwrap();
    let rows = db.calls().unwrap();
    assert_eq!(rows.len(), 2);
    assert_eq!(rows[0]["recoveredDurationMs"], 200);
    let stored = db.open_call(id).unwrap();
    assert_eq!(
        stored["recoveredRanges"]["you"],
        json!([[0, 80], [180, 200]])
    );
    assert_eq!(stored["recoveredCameraMs"], json!([]));
    let adjacent = db.media(id, 0, 200, Some("you")).unwrap();
    assert_eq!(
        adjacent.iter().map(|chunk| chunk.at_ms).collect::<Vec<_>>(),
        [0, 180]
    );
}
