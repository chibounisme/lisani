use super::*;
use crate::history::phrases::{Segment, encode, restore};
use serde_json::json;

const WORDS: &str = "Café opens بسلام";

fn segments() -> Vec<Segment> {
    vec![
        Segment {
            start_ms: 0,
            end_ms: 400,
            text: "Café opens".into(),
        },
        Segment {
            start_ms: 600,
            end_ms: 1000,
            text: "بسلام".into(),
        },
    ]
}

fn recognized() -> Clip {
    let clip = Clip::from_input(vec![0.12; RATE], RATE, false).unwrap();
    clip.speech_verified.store(true, Ordering::Release);
    clip
}

fn request() -> Save {
    serde_json::from_value(json!({
        "summary":{"exercise":"conversation-personal","language":"English","followUp":false,"durationMs":1000},
        "audioId":5,"transcript":WORDS,"phrases":segments()
    })).unwrap()
}

fn count(store: &History) -> i64 {
    store
        .0
        .query_row("SELECT count(*) FROM session_phrases", [], |row| row.get(0))
        .unwrap()
}

#[test]
fn native_phrase_ranges_survive_restart_without_saving_a_second_transcript() {
    let dir = tempfile::tempdir().unwrap();
    let mut store = History::open(dir.path()).unwrap();
    let clip = recognized();
    let session = studio::Session::default();
    let id = store.save(request(), Some(&clip), &session).unwrap();
    drop(store);
    let mut store = History::open(dir.path()).unwrap();
    let list = json!(store.list().unwrap());
    assert_eq!(list[0]["hasText"], true);
    assert_eq!(list[0]["hasAudio"], true);
    assert_eq!(list[0]["hasReview"], false);
    assert!(list[0].get("phrases").is_none());
    assert!(!list.to_string().contains("Café"));
    let item = store.get(id).unwrap();
    assert_eq!(item.spans.as_deref(), Some("[[0,400,11],[600,1000,10]]"));
    let take = from_wav(item.wav.as_ref().unwrap()).unwrap().summary(1);
    let phrases = restore(
        item.spans.as_deref(),
        item.transcript.as_deref(),
        Some(&take),
    )
    .unwrap();
    assert_eq!(phrases, segments());
    assert_eq!(
        json!(phrases[1]),
        json!({"startMs":600,"endMs":1000,"text":"بسلام"})
    );
    store.remove(Some(id)).unwrap();
    assert_eq!(count(&store), 0);
    store.save(request(), Some(&clip), &session).unwrap();
    store.remove(None).unwrap();
    assert_eq!(count(&store), 0);
}

#[test]
fn missing_consent_audio_or_matching_text_keeps_other_choices_without_spans() {
    let dir = tempfile::tempdir().unwrap();
    let mut store = History::open(dir.path()).unwrap();
    let session = studio::Session::default();
    let clip = recognized();
    let silent = Clip::from_input(vec![0.0; RATE], RATE, false).unwrap();
    for (save, audio) in [
        (
            Save {
                phrases: vec![],
                ..request()
            },
            Some(&clip),
        ),
        (
            Save {
                transcript: None,
                ..request()
            },
            Some(&clip),
        ),
        (
            Save {
                transcript: Some("Edited words".into()),
                ..request()
            },
            Some(&clip),
        ),
        (
            Save {
                audio_id: None,
                ..request()
            },
            None,
        ),
        (request(), Some(&silent)),
    ] {
        let original = save.transcript.clone();
        let id = store.save(save, audio, &session).unwrap();
        let item = store.get(id).unwrap();
        assert_eq!(item.transcript, original);
        assert_eq!(item.wav.is_some(), audio.is_some());
        assert!(item.spans.is_none());
    }
    assert_eq!(count(&store), 0);
}

#[test]
fn unsafe_native_ranges_and_damaged_offsets_never_become_playback_targets() {
    for (start, end) in [(20, 80), (600, 600), (800, 700), (850, 1001)] {
        let mut parts = segments();
        parts[1].start_ms = start;
        parts[1].end_ms = end;
        let clip = recognized();
        assert!(encode(Some(&clip), Some(WORDS), &parts).is_none());
    }
    let mut clip = recognized();
    let take = clip.summary(1);
    for invalid in [
        "invalid",
        "[]",
        "[[0,400,4]]",
        "[[0,400,11]]",
        "[[0,400,9],[600,1000,12]]",
        "[[0,400,11],[399,1000,10]]",
        "[[0,400,11],[650,1001,10]]",
        "[[0,400,11],[650,700,18446744073709551615]]",
    ] {
        assert!(restore(Some(invalid), Some(WORDS), Some(&take)).is_none());
    }
    let spans = encode(Some(&clip), Some(WORDS), &segments());
    assert!(restore(spans.as_deref(), Some(WORDS), None).is_none());
    assert!(restore(spans.as_deref(), None, Some(&take)).is_none());
    clip.interrupted = true;
    assert!(encode(Some(&clip), Some(WORDS), &segments()).is_none());
    assert!(restore(spans.as_deref(), Some(WORDS), Some(&clip.summary(1))).is_none());
}

#[test]
fn excessively_fragmented_transcripts_save_normally_without_timings() {
    let clip = recognized();
    let mut save = request();
    save.phrases = (0..513)
        .map(|start_ms| Segment {
            start_ms,
            end_ms: start_ms + 1,
            text: "a".into(),
        })
        .collect();
    save.transcript = Some(vec!["a"; 513].join(" "));
    let dir = tempfile::tempdir().unwrap();
    let mut store = History::open(dir.path()).unwrap();
    let id = store
        .save(save, Some(&clip), &studio::Session::default())
        .unwrap();
    let item = store.get(id).unwrap();
    assert!(item.transcript.is_some() && item.wav.is_some() && item.spans.is_none());
}
