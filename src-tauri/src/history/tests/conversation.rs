use super::*;
use serde_json::{Value, json};

pub(super) fn summary() -> Value {
    json!({
        "exercise":"conversation-interview", "language":"English", "followUp":true,
        "durationMs":4000, "speechMs":3000, "gaps":1,
        "conversation":{
            "version":1, "model":"gpt-live-1.2", "difficulty":"everyday", "mode":"manual",
            "answers":2, "recordingMs":9000, "spanMs":8200, "speechMs":6800,
            "gaps":2, "gapMs":1200, "words":15,
            "pitchTurns":2, "pitchSum":18, "endingTurns":2, "endingSum":-3,
            "assessment":{"clarity":"yes","relevance":"partly","goal":"insufficient"}
        }
    })
}

fn request(summary: &Value) -> serde_json::Result<Save> {
    serde_json::from_value(json!({"summary": summary}))
}

fn rejects(summary: &Value) {
    if let Ok(request) = request(summary) {
        assert_eq!(request.validate(None), Err(INVALID), "{summary}");
    }
}

#[test]
fn only_the_aggregates_and_labels_round_trip_without_text_or_audio() {
    let directory = tempfile::tempdir().unwrap();
    let mut store = History::open(directory.path()).unwrap();
    let full = summary();
    let mut local = summary();
    let totals = local["conversation"].as_object_mut().unwrap();
    totals.remove("assessment");
    totals.insert("words".into(), Value::Null);
    local["language"] = json!("Arabic");
    let session = studio::Session::default();
    for data in [&full, &local] {
        store.save(request(data).unwrap(), None, &session).unwrap();
    }
    drop(store);
    let rows = History::open(directory.path()).unwrap().list().unwrap();
    assert_eq!(rows.len(), 2);
    for (row, expected) in rows.iter().rev().zip([full, local]) {
        assert!(!row.has_text && !row.has_audio);
        let saved = serde_json::to_value(row.summary.as_ref().unwrap()).unwrap();
        assert_eq!(saved["conversation"], expected["conversation"]);
        assert_eq!(saved["language"], expected["language"]);
    }
}

#[test]
fn a_single_answer_can_have_no_gaps_or_pitch_estimate() {
    let mut data = summary();
    data["followUp"] = json!(false);
    data["gaps"] = json!(0);
    data["conversation"] = json!({
        "version":1, "model":"gpt-6-luna", "difficulty":"gentle", "mode":"hold",
        "answers":1, "recordingMs":4000, "spanMs":3000, "speechMs":3000,
        "gaps":0, "gapMs":0, "words":1,
        "pitchTurns":0, "pitchSum":0, "endingTurns":0, "endingSum":0,
        "assessment":{"clarity":"no","relevance":"yes","goal":"partly"}
    });
    assert!(request(&data).unwrap().validate(None).is_ok());
    data["conversation"]["recordingMs"] = json!(4020);
    rejects(&data);
    data["conversation"]["recordingMs"] = json!(4000);
    data["conversation"]["gapMs"] = json!(400);
    data["conversation"]["spanMs"] = json!(3400);
    rejects(&data);
}

#[test]
fn exercise_language_and_answer_must_match_the_conversation() {
    for (key, invalid) in [
        ("exercise", json!("retry-interview")),
        ("exercise", json!("conversation-")),
        ("language", Value::Null),
        ("language", json!("French")),
        ("signal", json!("clipping")),
        ("durationMs", Value::Null),
        ("durationMs", json!(0)),
        ("durationMs", json!(6000)),
        ("speechMs", json!(0)),
        ("speechMs", json!(3800)),
        ("gaps", json!(3)),
        ("conversation", Value::Null),
    ] {
        let mut data = summary();
        data[key] = invalid;
        rejects(&data);
    }
    let mut spanish = summary();
    spanish["language"] = json!("Spanish");
    spanish["conversation"]["words"] = Value::Null;
    spanish["conversation"]["model"] = json!("gpt-realtime-2.1");
    assert!(request(&spanish).unwrap().validate(None).is_ok());
    spanish["conversation"]["model"] = json!("gpt-6-luna");
    rejects(&spanish);
}

#[test]
fn the_entire_gap_must_fit_the_answer_that_contains_it() {
    let mut data = summary();
    data["conversation"]["gaps"] = json!(1);
    data["conversation"]["gapMs"] = json!(1000);
    assert!(request(&data).unwrap().validate(None).is_ok());
    data["conversation"]["gapMs"] = json!(1020);
    rejects(&data);
    data["gaps"] = json!(0);
    assert!(request(&data).unwrap().validate(None).is_ok());
    data["conversation"]["gapMs"] = json!(1220);
    rejects(&data);
}

#[test]
fn leading_silence_cannot_extend_the_pitch_window() {
    let mut data = json!({
        "exercise":"conversation-interview", "language":"English", "followUp":false,
        "durationMs":1000, "speechMs":580, "gaps":0,
        "conversation":{
            "version":1, "model":"gpt-realtime-2.1", "difficulty":"everyday", "mode":"manual",
            "answers":1, "recordingMs":1000, "spanMs":600, "speechMs":580,
            "gaps":0, "gapMs":0, "words":null,
            "pitchTurns":1, "pitchSum":10, "endingTurns":0, "endingSum":0
        }
    });
    assert!(request(&data).unwrap().validate(None).is_ok());
    data["conversation"]["spanMs"] = json!(580);
    rejects(&data);
}

#[test]
fn malformed_or_impossible_totals_are_refused() {
    for (key, invalid) in [
        ("version", json!(2)),
        ("model", json!("fake")),
        ("mode", json!("unknown")),
        ("difficulty", json!("easy")),
        ("prompt", json!("Private")),
        ("answers", json!(0)),
        ("answers", json!(u32::MAX)),
        ("recordingMs", json!(124001)),
        ("spanMs", json!(9200)),
        ("spanMs", json!(7980)),
        ("speechMs", json!(u32::MAX)),
        ("speechMs", json!(5400)),
        ("speechMs", json!(6801)),
        ("gaps", json!(u32::MAX)),
        ("gapMs", json!(780)),
        ("gapMs", json!(1600)),
        ("words", json!(0)),
        ("words", json!(1)),
        ("words", json!(1.6)),
        ("words", json!(u32::MAX)),
        ("pitchTurns", json!(3)),
        ("pitchTurns", json!(0)),
        ("pitchSum", json!(161)),
        ("pitchSum", json!(-1)),
        ("endingTurns", json!(3)),
        ("endingTurns", json!(0)),
        ("endingSum", json!(i32::MIN)),
        ("endingSum", json!(201)),
        ("assessment", Value::Null),
        ("assessment", json!(["yes", "no", "partly"])),
    ] {
        let mut data = summary();
        data["conversation"][key] = invalid;
        rejects(&data);
    }
    let mut data = summary();
    data["conversation"]
        .as_object_mut()
        .unwrap()
        .remove("words");
    rejects(&data);
}

#[test]
fn ratings_cannot_include_model_text_or_arbitrary_fields() {
    for (key, invalid) in [
        ("reason", json!("Private")),
        ("clarity", json!("YES")),
        ("relevance", json!({"yes":null})),
        ("goal", json!(1)),
    ] {
        let mut data = summary();
        data["conversation"]["assessment"][key] = invalid;
        rejects(&data);
    }
}

#[test]
fn an_attached_clip_must_be_verified_and_uninterrupted() {
    let mut request = request(&summary()).unwrap();
    request.audio_id = Some(1);
    let mut clip = Clip::from_input(vec![0.12; RATE * 4], RATE, false).unwrap();
    assert_eq!(request.validate(Some(&clip)), Err(INVALID));
    clip.speech_verified.store(true, Ordering::Release);
    assert!(request.validate(Some(&clip)).is_ok());
    clip.interrupted = true;
    assert_eq!(request.validate(Some(&clip)), Err(INVALID));
}

#[test]
fn stored_invalid_totals_are_unreadable_but_still_deletable() {
    let directory = tempfile::tempdir().unwrap();
    let mut store = History::open(directory.path()).unwrap();
    let mut damaged = summary();
    damaged["conversation"]["spanMs"] = json!(0);
    store
        .0
        .execute(
            "INSERT INTO sessions(summary,interrupted) VALUES(?1,0)",
            [damaged.to_string()],
        )
        .unwrap();
    let rows = store.list().unwrap();
    assert!(rows[0].summary.is_none());
    store.remove(Some(rows[0].id)).unwrap();
    assert!(store.list().unwrap().is_empty());
}
