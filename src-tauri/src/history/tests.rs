mod answers;
mod conversation;
mod moments;
mod phrases;
mod review;

use super::records::{MeasurementIssue, Summary};
use super::*;
use crate::audio::RATE;

fn entry() -> Save {
    Save {
        batch: None,
        phrases: Vec::new(),
        moments: Vec::new(),
        keep_camera: false,
        review: None,
        summary: Summary {
            exercise: "release".into(),
            follow_up: false,
            language: None,
            conversation: None,
            duration_ms: Some(1000),
            signal: None,
            speech_ms: Some(800),
            gaps: Some(1),
            wpm: None,
            ease: Some(2),
            clarity: None,
            participation: None,
            expression: None,
            finding_words: None,
            reasoning: None,
        },
        audio_id: None,
        transcript: None,
        reflection: None,
        mark_ms: None,
    }
}

#[test]
fn missing_measurements_keep_their_reason_without_audio_or_a_migration() {
    let directory = tempfile::tempdir().unwrap();
    let mut store = History::open(directory.path()).unwrap();
    let old = r#"{"exercise":"release","followUp":false,"durationMs":1000}"#;
    store
        .0
        .execute(
            "INSERT INTO sessions(summary,interrupted) VALUES(?1,0)",
            [old],
        )
        .unwrap();
    let mut clipped = entry();
    clipped.summary.signal = Some(MeasurementIssue::Clipping);
    clipped.summary.speech_ms = None;
    clipped.summary.gaps = None;
    store
        .save(clipped, None, &studio::Session::default())
        .unwrap();
    drop(store);

    let rows = History::open(directory.path()).unwrap().list().unwrap();
    let recent = rows[0].summary.as_ref().unwrap();
    assert!(recent.signal == Some(MeasurementIssue::Clipping));
    assert!(!rows[0].has_audio && !rows[0].has_text);
    let previous = rows[1].summary.as_ref().unwrap();
    assert!(previous.signal.is_none());
    assert!(previous.conversation.is_none());
    assert_eq!(previous.duration_ms, Some(1000));
    assert!(
        serde_json::to_value(previous)
            .unwrap()
            .get("language")
            .is_none()
    );
}

#[test]
fn conversation_languages_survive_a_restart() {
    let directory = tempfile::tempdir().unwrap();
    let mut store = History::open(directory.path()).unwrap();
    let session = studio::Session::default();
    let languages = ["English", "Arabic", "French", "Spanish"];
    for language in languages {
        let request = serde_json::from_value(serde_json::json!({
            "summary": {
                "exercise": "conversation-personal",
                "followUp": false,
                "language": language,
                "durationMs": 1000
            }
        }))
        .unwrap();
        store.save(request, None, &session).unwrap();
    }
    drop(store);

    let rows = History::open(directory.path()).unwrap().list().unwrap();
    assert_eq!(rows.len(), languages.len());
    for (row, language) in rows.iter().rev().zip(languages) {
        assert_eq!(
            serde_json::to_value(row).unwrap()["summary"]["language"],
            language
        );
    }
}

#[test]
fn saved_languages_are_limited_to_partner_choices() {
    for language in ["", "english", "unknown"] {
        let request = serde_json::json!({
            "summary": {"exercise": "conversation-personal", "followUp": false, "language": language}
        });
        assert!(serde_json::from_value::<Save>(request).is_err());
    }
}

#[test]
fn a_reason_cannot_contain_arbitrary_text_or_conflict_with_the_recording() {
    let invalid = r#"{"exercise":"release","followUp":false,"signal":"unknown"}"#;
    assert!(serde_json::from_str::<Summary>(invalid).is_err());
    let mut request = entry();
    request.summary.signal = Some(MeasurementIssue::Interrupted);
    assert_eq!(request.validate(None), Err(INVALID));
    request.summary.speech_ms = None;
    request.summary.gaps = None;
    request.summary.duration_ms = None;
    assert_eq!(request.validate(None), Err(INVALID));
    request.summary.duration_ms = Some(1000);
    request.audio_id = Some(3);
    let mut clip = Clip::from_input(vec![0.12; RATE], RATE, false).unwrap();
    assert_eq!(request.validate(Some(&clip)), Err(INVALID));
    clip.interrupted = true;
    assert!(request.validate(Some(&clip)).is_ok());
}

#[test]
fn history_defaults_to_measures_and_deletion_survives_a_restart() {
    let directory = tempfile::tempdir().unwrap();
    let at = directory.path();
    let mut store = History::open(at).unwrap();
    let session = studio::Session::default();
    let summary = store.save(entry(), None, &session).unwrap();
    let clip = Clip::from_input(vec![0.12; RATE], RATE, false).unwrap();
    let saved = store
        .save(
            Save {
                audio_id: Some(9),
                transcript: Some("One fictional sentence.".into()),
                ..entry()
            },
            Some(&clip),
            &session,
        )
        .unwrap();
    drop(store);
    let mut store = History::open(at).unwrap();
    assert_eq!(store.list().unwrap().len(), 2);
    let first = store.get(summary).unwrap();
    assert!(first.wav.is_none() && first.transcript.is_none() && first.reflection.is_none());
    let second = store.get(saved).unwrap();
    assert_eq!(
        second.transcript.as_deref(),
        Some("One fictional sentence.")
    );
    assert_eq!(from_wav(&second.wav.unwrap()).unwrap().duration_ms(), 1000);
    store.remove(Some(saved)).unwrap();
    drop(store);
    let mut store = History::open(at).unwrap();
    assert!(store.get(saved).is_err());
    assert_eq!(store.list().unwrap()[0].id, summary);
    store.remove(None).unwrap();
    assert!(History::open(at).unwrap().list().unwrap().is_empty());
}

#[test]
fn invalid_or_discarded_answers_never_reach_history() {
    let directory = tempfile::tempdir().unwrap();
    let mut store = History::open(directory.path()).unwrap();
    let mut studio = studio::Studio::default();
    let session = studio.session.clone();
    let mut bad = entry();
    bad.summary.ease = Some(4);
    assert!(store.save(bad, None, &session).is_err());
    let mut bad = entry();
    bad.summary.speech_ms = Some(2000);
    assert!(store.save(bad, None, &session).is_err());
    let clip = Clip::from_input(vec![0.12; RATE], RATE, false).unwrap();
    assert!(store.save(entry(), Some(&clip), &session).is_err());
    let mut marked = entry();
    marked.audio_id = Some(7);
    marked.mark_ms = Some(1000);
    assert!(store.save(marked, Some(&clip), &session).is_err());
    let mut discarded = entry();
    discarded.audio_id = Some(7);
    clip.cancelled.store(true, Ordering::Release);
    assert!(store.save(discarded, Some(&clip), &session).is_err());
    studio.clear();
    assert!(store.save(entry(), None, &session).is_err());
    assert!(store.list().unwrap().is_empty());
}

#[test]
fn a_damaged_summary_can_be_deleted_without_losing_nearby_practices() {
    let directory = tempfile::tempdir().unwrap();
    let mut store = History::open(directory.path()).unwrap();
    let session = studio::Session::default();
    let good = store.save(entry(), None, &session).unwrap();
    let bad = store.save(entry(), None, &session).unwrap();
    store
        .0
        .execute("UPDATE sessions SET summary='invalid' WHERE id=?1", [bad])
        .unwrap();
    let rows = store.list().unwrap();
    assert_eq!(rows[0].id, bad);
    assert!(rows[0].summary.is_none());
    assert_eq!(rows[1].id, good);
    assert!(rows[1].summary.is_some());
    store.remove(Some(bad)).unwrap();
    assert_eq!(store.list().unwrap().len(), 1);
}
