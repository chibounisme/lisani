use super::*;
use crate::camera::Frame;
use serde_json::{Value, json};

fn captured() -> Clip {
    let mut clip = Clip::from_input(vec![0.12; RATE], RATE, false).unwrap();
    clip.speech_verified.store(true, Ordering::Release);
    for at_ms in [500, 700, 900] {
        clip.frames.push(Frame {
            at_ms,
            jpeg: vec![0xff, 0xd8, 1, 2, 0xff, 0xd9],
        });
    }
    clip
}

fn request() -> Value {
    json!({
        "summary":{"exercise":"conversation-personal","language":"English","followUp":false,"durationMs":1000},
        "audioId":1,
        "transcript":"I I has time.",
        "phrases":[{"startMs":30,"endMs":490,"text":"I I has"},{"startMs":600,"endMs":950,"text":"time."}],
        "keepCamera":true,
        "moments":[
            {"kind":"repetition","startMs":30,"endMs":210,"status":"confirmed"},
            {"kind":"grammar","startMs":100,"endMs":460,"original":"I has","suggestion":"I have"},
            {"kind":"visual","startMs":490,"endMs":920,"status":"dismissed"}
        ]
    })
}

fn save(value: Value) -> Save {
    serde_json::from_value(value).unwrap()
}

fn count(db: &History) -> i64 {
    db.0.query_row(
        "SELECT (SELECT count(*) FROM session_frames)+(SELECT count(*) FROM session_moments)",
        [],
        |row| row.get(0),
    )
    .unwrap()
}

#[test]
fn opted_in_checkpoints_and_frames_survive_restart_then_delete_with_the_take() {
    let dir = tempfile::tempdir().unwrap();
    let mut db = History::open(dir.path()).unwrap();
    let clip = captured();
    let session = studio::Session::default();
    // A version 2 database already has saved sessions and phrase timings.
    let previous = db.save(entry(), None, &session).unwrap();
    db.0.execute_batch(
        "DROP TABLE session_moments; DROP TABLE session_frames; DROP INDEX saved_answer;
            ALTER TABLE sessions DROP COLUMN answer_number;
            ALTER TABLE sessions DROP COLUMN owner_id;
            PRAGMA user_version=2;",
    )
    .unwrap();
    drop(db);
    let mut db = History::open(dir.path()).unwrap();
    assert!(db.get(previous).is_ok());
    let id = db.save(save(request()), Some(&clip), &session).unwrap();
    drop(db);
    let mut db = History::open(dir.path()).unwrap();
    assert_eq!(count(&db), 4);
    let listing = json!(db.list().unwrap());
    for hidden in ["frames", "moments", "I have", "confirmed", "repetition"] {
        assert!(!listing.to_string().contains(hidden));
    }
    let stored = db.get(id).unwrap();
    let take = from_wav(stored.wav.as_deref().unwrap()).unwrap().summary(1);
    let phrases = crate::history::phrases::restore(
        stored.spans.as_deref(),
        stored.transcript.as_deref(),
        Some(&take),
    );
    let (moments, frames) = db.checkpoints(id, Some(&take), phrases.as_deref());
    assert_eq!(json!(moments), request()["moments"]);
    assert_eq!(json!(frames), json!(clip.frames));
    db.remove(Some(id)).unwrap();
    assert_eq!(count(&db), 0);
    db.save(save(request()), Some(&clip), &session).unwrap();
    db.remove(None).unwrap();
    assert_eq!(count(&db), 0);
}

#[test]
fn no_media_or_text_sneaks_into_audio_only_checkpoints() {
    let dir = tempfile::tempdir().unwrap();
    let mut db = History::open(dir.path()).unwrap();
    let clip = captured();
    let mut item = request();
    item["moments"].as_array_mut().unwrap().truncate(1);
    for field in ["transcript", "phrases", "keepCamera"] {
        item.as_object_mut().unwrap().remove(field);
    }
    let id = db
        .save(save(item.clone()), Some(&clip), &studio::Session::default())
        .unwrap();
    assert_eq!(count(&db), 1);
    let (moments, frames) = db.checkpoints(id, Some(&clip.summary(1)), None);
    assert!(frames.is_empty());
    assert_eq!(json!(moments), item["moments"]);
    assert!(db.get(id).unwrap().transcript.is_none());
}

#[test]
fn unsupported_or_out_of_range_markers_rollback_the_entire_save() {
    let dir = tempfile::tempdir().unwrap();
    let mut db = History::open(dir.path()).unwrap();
    let mut clip = captured();
    let session = studio::Session::default();
    for (path, invalid) in [
        ("/keepCamera", json!(false)),
        ("/transcript", json!("Edited text")),
        ("/moments/0/startMs", json!(211)),
        ("/moments/0/endMs", json!(1001)),
        ("/moments/1/startMs", json!(500)),
        ("/moments/1/original", json!("time.")),
        ("/moments/1/suggestion", json!("I has")),
        ("/moments/2/endMs", json!(900)),
        ("/moments/1/kind", json!("pause")),
        ("/moments", json!(vec![request()["moments"][0].clone(); 13])),
    ] {
        let mut item = request();
        *item.pointer_mut(path).unwrap() = invalid;
        assert!(
            db.save(save(item), Some(&clip), &session).is_err(),
            "{path}"
        );
    }
    let mut item = request();
    item["moments"][0]["status"] = json!("diagnosed");
    assert!(serde_json::from_value::<Save>(item).is_err());
    let mut item = request();
    item["frames"] = json!(clip.frames);
    assert!(serde_json::from_value::<Save>(item).is_err());
    let mut missing = save(request());
    missing.audio_id = None;
    assert!(db.save(missing, None, &session).is_err());
    clip.cancelled.store(true, Ordering::Release);
    assert!(db.save(save(request()), Some(&clip), &session).is_err());
    clip.cancelled.store(false, Ordering::Release);
    clip.frames.clear();
    assert!(db.save(save(request()), Some(&clip), &session).is_err());
    assert!(db.list().unwrap().is_empty());
    assert_eq!(count(&db), 0);
}

#[test]
fn damaged_evidence_never_creates_targets_or_prevents_audio_replay() {
    let dir = tempfile::tempdir().unwrap();
    let mut db = History::open(dir.path()).unwrap();
    let clip = captured();
    let id = db
        .save(save(request()), Some(&clip), &studio::Session::default())
        .unwrap();
    let take = clip.summary(1);
    db.0.execute("UPDATE session_frames SET jpeg=X'00'", [])
        .unwrap();
    let (moments, frames) = db.checkpoints(id, Some(&take), None);
    assert!(frames.is_empty());
    assert_eq!(json!(moments), json!([request()["moments"][0]]));
    db.0.execute("UPDATE session_moments SET moments='invalid'", [])
        .unwrap();
    assert!(db.checkpoints(id, Some(&take), None).0.is_empty());
    assert!(db.get(id).unwrap().wav.is_some());
}

#[test]
fn lip_motion_checkpoints_require_several_frames_but_no_pause() {
    let dir = tempfile::tempdir().unwrap();
    let mut db = History::open(dir.path()).unwrap();
    let session = studio::Session::default();
    let mut clip = captured();
    clip.frames[1].at_ms = 600;
    clip.frames[2].at_ms = 700;
    let mut item = request();
    item["moments"] = json!([{"kind":"articulation","startMs":480,"endMs":720}]);
    let id = db.save(save(item.clone()), Some(&clip), &session).unwrap();
    let (moments, _) = db.checkpoints(id, Some(&clip.summary(1)), None);
    assert_eq!(json!(moments), item["moments"]);
    item["keepCamera"] = json!(false);
    assert!(db.save(save(item.clone()), Some(&clip), &session).is_err());
    item["keepCamera"] = json!(true);
    clip.frames.pop();
    assert!(db.save(save(item), Some(&clip), &session).is_err());
}
