use super::*;
use serde_json::{Value, json};

fn batch() -> Value {
    json!({
        "summary":conversation::summary(),
        "audioId":1,"transcript":"Second answer",
        "reflection":"Keep this",
        "batch":{
            "selectedNumber":2,
            "others":[{
                "audioId":2,"answerNumber":1,"transcript":"Earlier answer",
                "phrases":[{"startMs":150,"endMs":3000,"text":"Earlier answer"}],
                "markMs":800,
                "moments":[{"kind":"repetition","startMs":150,"endMs":3000,"status":"confirmed"}]
            }]
        }
    })
}

fn studio() -> studio::Studio {
    let mut studio = studio::Studio::default();
    for seconds in [4, 5] {
        let clip = Clip::from_input(vec![0.12; RATE * seconds], RATE, false).unwrap();
        clip.speech_verified.store(true, Ordering::Release);
        studio.insert(clip).unwrap();
    }
    studio
}

fn keep(studio: &studio::Studio, db: &mut History, data: Value) -> Result<i64, &'static str> {
    let mut save: Save = serde_json::from_value(data).unwrap();
    save.batch.as_mut().unwrap().resolve(studio)?;
    db.save(save, Some(&studio.clip(1).unwrap()), &studio.session)
}

#[test]
fn multiple_answers_are_one_run_and_reopen_individually_after_restart() {
    let dir = tempfile::tempdir().unwrap();
    let mut db = History::open(dir.path()).unwrap();
    let studio = studio();
    let id = keep(&studio, &mut db, batch()).unwrap();
    drop(db);
    let mut db = History::open(dir.path()).unwrap();
    assert_eq!(db.list().unwrap().len(), 1);
    assert_eq!(db.recording(id, None).unwrap(), (id, Some(2), vec![1, 2]));
    assert_eq!(db.recording(id, Some(2)).unwrap().0, id);
    assert_eq!(
        db.get(id).unwrap().transcript.as_deref(),
        Some("Second answer")
    );
    assert!(db.recording(id, Some(3)).is_err());
    let first = db.recording(id, Some(1)).unwrap().0;
    assert_ne!(first, id);
    assert!(db.recording(first, None).is_err());
    let stored = db.get(first).unwrap();
    assert_eq!(stored.reflection.as_deref(), Some("Keep this"));
    assert_eq!(stored.transcript.as_deref(), Some("Earlier answer"));
    assert_eq!(stored.mark_ms, Some(800));
    assert!(stored.spans.is_some());
    let take = from_wav(&stored.wav.unwrap()).unwrap().summary(1);
    assert_eq!(take.duration_ms, 5000);
    let moments = db.checkpoints(first, Some(&take), None).0;
    assert_eq!(json!(moments), batch()["batch"]["others"][0]["moments"]);
    db.remove(Some(id)).unwrap();
    assert!(db.get(first).is_err());
    assert!(db.checkpoints(first, Some(&take), None).0.is_empty());
    assert!(db.list().unwrap().is_empty());
}

#[test]
fn invalid_transcript_duplicate_audio_wrong_count_or_discard_aborts_all_answers() {
    let dir = tempfile::tempdir().unwrap();
    let mut db = History::open(dir.path()).unwrap();
    let studio = studio();
    for (path, value) in [
        ("/batch/others/0/transcript", json!("a".repeat(64001))),
        ("/batch/selectedNumber", json!(3)),
        ("/batch/others/0/audioId", json!(1)),
        ("/batch/others/0/audioId", json!(4)),
        ("/batch/others/0/answerNumber", json!(2)),
        ("/batch/others/0/markMs", json!(5000)),
        ("/batch/others", json!([])),
        (
            "/batch/others",
            json!(vec![batch()["batch"]["others"][0].clone(); 6]),
        ),
        ("/summary/conversation/recordingMs", json!(9100)),
    ] {
        let mut item = batch();
        *item.pointer_mut(path).unwrap() = value;
        assert!(keep(&studio, &mut db, item).is_err(), "{path}");
    }
    studio
        .clip(2)
        .unwrap()
        .cancelled
        .store(true, Ordering::Release);
    assert!(keep(&studio, &mut db, batch()).is_err());
    assert!(db.list().unwrap().is_empty());
}

#[test]
fn camera_and_transcript_follow_each_answer_independently_of_selection() {
    let dir = tempfile::tempdir().unwrap();
    let mut db = History::open(dir.path()).unwrap();
    for camera in [1, 2] {
        let mut studio = studio::Studio::default();
        for (id, seconds) in [(1, 4), (2, 5)] {
            let mut clip = Clip::from_input(vec![0.12; RATE * seconds], RATE, false).unwrap();
            clip.speech_verified.store(true, Ordering::Release);
            if id == camera {
                clip.frames.push(crate::camera::Frame {
                    at_ms: 200,
                    jpeg: include_bytes!("../../camera/gray.jpg").to_vec(),
                });
            }
            studio.insert(clip).unwrap();
        }
        let mut item = batch();
        item["keepCamera"] = json!(true);
        item["transcript"] = Value::Null;
        item["reflection"] = Value::Null;
        let id = keep(&studio, &mut db, item).unwrap();
        assert!(db.list().unwrap()[0].has_text);
        let sibling = db.recording(id, Some(1)).unwrap().0;
        assert_eq!(
            db.get(sibling).unwrap().transcript.as_deref(),
            Some("Earlier answer")
        );
        assert!(db.get(id).unwrap().transcript.is_none());
        for (clip, row) in [(1, id), (2, sibling)] {
            let take = studio.clip(clip).unwrap().summary(clip);
            assert_eq!(
                db.checkpoints(row, Some(&take), None).1.len(),
                usize::from(clip == camera)
            );
        }
    }
}

#[test]
fn broken_selected_audio_keeps_notes_and_sibling_navigation() {
    let dir = tempfile::tempdir().unwrap();
    let mut db = History::open(dir.path()).unwrap();
    let id = keep(&studio(), &mut db, batch()).unwrap();
    db.0.execute("UPDATE sessions SET wav=X'00' WHERE id=?1", [id])
        .unwrap();
    let shared = studio::SharedStudio::default();
    let session = shared.lock().unwrap().session.clone();
    let detail = db.details(id, None, &session, &shared).unwrap();
    assert!(detail.audio_unavailable && detail.take.is_none());
    assert_eq!(detail.answer_numbers, vec![1, 2]);
    assert_eq!(detail.reflection.as_deref(), Some("Keep this"));
    assert_eq!(detail.transcript.as_deref(), Some("Second answer"));
    let sibling = db.details(id, Some(1), &session, &shared).unwrap();
    assert!(!sibling.audio_unavailable);
    assert_eq!(sibling.take.unwrap().duration_ms, 5000);
}

#[test]
fn six_available_camera_answers_keep_their_own_frames_when_earlier_audio_expired() {
    let dir = tempfile::tempdir().unwrap();
    let mut db = History::open(dir.path()).unwrap();
    let mut studio = studio::Studio::default();
    for take in 1..=6 {
        let mut clip = Clip::from_input(vec![0.12; RATE * 4], RATE, false).unwrap();
        clip.speech_verified.store(true, Ordering::Release);
        for at_ms in [500, 700, 900] {
            clip.frames.push(crate::camera::Frame {
                at_ms,
                jpeg: vec![0xff, 0xd8, take, 0xff, 0xd9],
            });
        }
        studio.insert(clip).unwrap();
    }
    let mut item = batch();
    let totals = &mut item["summary"]["conversation"];
    totals["answers"] = json!(7);
    totals["recordingMs"] = json!(28_000);
    totals["speechMs"] = json!(21_000);
    totals["spanMs"] = json!(24_000);
    item["keepCamera"] = json!(true);
    item["transcript"] = Value::Null;
    let moments = json!([{"kind":"visual","startMs":400,"endMs":1000}]);
    item["moments"] = moments.clone();
    item["batch"]["others"] = Value::Array(
        (2..=6)
            .map(|n| {
                json!({
                    "audioId":n, "answerNumber":n+1, "moments":moments
                })
            })
            .collect(),
    );
    let id = keep(&studio, &mut db, item).unwrap();
    assert_eq!(db.list().unwrap().len(), 1);
    assert_eq!(db.recording(id, None).unwrap().2, vec![2, 3, 4, 5, 6, 7]);
    assert!(db.recording(id, Some(1)).is_err());
    for number in 2..=7 {
        let (answer, _, _) = db.recording(id, Some(number)).unwrap();
        let stored = db.get(answer).unwrap();
        assert!(stored.transcript.is_none());
        let take = from_wav(&stored.wav.unwrap()).unwrap().summary(1);
        let (found, frames) = db.checkpoints(answer, Some(&take), None);
        assert_eq!(json!(found), moments);
        assert_eq!(frames[0].jpeg[2], (number - 1) as u8);
    }
    db.remove(None).unwrap();
    let remaining: i64 =
        db.0.query_row("SELECT count(*) FROM session_frames", [], |r| r.get(0))
            .unwrap();
    assert_eq!(remaining, 0);
}
