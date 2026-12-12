use super::records::Summary;
use super::*;
use crate::audio::RATE;

fn entry() -> Save {
    Save {
        summary: Summary {
            exercise: "release".into(),
            follow_up: false,
            duration_ms: Some(1000),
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
fn history_defaults_to_measures_and_deletion_survives_a_restart() {
    let directory = tempfile::tempdir().unwrap();
    let at = directory.path();
    let mut store = History::open(at).unwrap();
    let summary = store.save(entry(), None).unwrap();
    let clip = Clip::from_input(vec![0.12; RATE], RATE, false).unwrap();
    let saved = store
        .save(
            Save {
                audio_id: Some(9),
                transcript: Some("One fictional sentence.".into()),
                ..entry()
            },
            Some(&clip),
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
