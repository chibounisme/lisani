use super::*;
use serde_json::{Value, json};

fn example() -> Value {
    let mut summary = conversation::summary();
    summary["exercise"] = json!("conversation-personal");
    json!({
        "summary":summary,
        "review":{
            "scene":{"situation":"Ask for an extension.","listener":"My team lead"},
            "answerNumber":2,
            "feedback":{
                "text":"Try suggesting a date for the handover.",
                "assessment":{
                    "answers":2,
                    "clarity":{"rating":"yes","reason":"The request was clear.","evidence":[1,2]},
                    "relevance":{"rating":"partly","reason":"The new date was missing.","evidence":[2]},
                    "goal":{"rating":"insufficient","reason":"No decision was recorded.","evidence":[]}
                }
            }
        }
    })
}

fn reviews(store: &History) -> i64 {
    store
        .0
        .query_row("SELECT count(*) FROM session_reviews", [], |row| row.get(0))
        .unwrap()
}

#[test]
fn older_rows_stay_private_and_only_the_opted_in_listener_appears_in_lists() {
    let dir = tempfile::tempdir().unwrap();
    let session = studio::Session::default();
    let mut store = History::open(dir.path()).unwrap();
    let old = store.save(entry(), None, &session).unwrap();
    store
        .0
        .execute_batch(
            "DROP TABLE session_reviews; DROP TABLE session_phrases; DROP INDEX saved_answer;
            ALTER TABLE sessions DROP COLUMN answer_number;
            ALTER TABLE sessions DROP COLUMN owner_id;
            PRAGMA user_version=1;",
        )
        .unwrap();
    drop(store);

    let mut store = History::open(dir.path()).unwrap();
    let data = example();
    let measurements = json!({"summary": data["summary"]});
    let private = store
        .save(
            serde_json::from_value(measurements).unwrap(),
            None,
            &session,
        )
        .unwrap();
    let saved = store
        .save(
            serde_json::from_value(data.clone()).unwrap(),
            None,
            &session,
        )
        .unwrap();
    drop(store);

    let mut store = History::open(dir.path()).unwrap();
    let rows = serde_json::to_value(store.list().unwrap()).unwrap();
    assert_eq!(rows[0]["hasReview"], true);
    assert_eq!(rows[0]["listener"], "My team lead");
    assert_eq!(rows[0]["hasText"], false);
    assert_eq!(rows[0]["hasAudio"], false);
    assert!(!rows.to_string().contains("extension"));
    assert!(!rows.to_string().contains("handover"));
    for (index, id) in [(1, private), (2, old)] {
        assert_eq!(rows[index]["id"], id);
        assert_eq!(rows[index]["hasReview"], false);
        assert!(rows[index].get("listener").is_none());
        assert!(store.get(id).unwrap().review.is_none());
    }
    assert_eq!(json!(store.get(saved).unwrap().review), data["review"]);
    assert_eq!(reviews(&store), 1);
    store.remove(Some(saved)).unwrap();
    assert_eq!(reviews(&store), 0);
    assert_eq!(store.list().unwrap().len(), 2);
}

#[test]
fn context_can_be_kept_without_feedback_and_is_removed_with_history() {
    let dir = tempfile::tempdir().unwrap();
    let mut store = History::open(dir.path()).unwrap();
    let mut data = example();
    data["summary"]["followUp"] = json!(false);
    data["summary"]["conversation"]
        .as_object_mut()
        .unwrap()
        .remove("assessment");
    data["review"].as_object_mut().unwrap().remove("feedback");
    data["review"]["answerNumber"] = json!(1);
    let id = store
        .save(
            serde_json::from_value(data.clone()).unwrap(),
            None,
            &studio::Session::default(),
        )
        .unwrap();
    assert_eq!(json!(store.get(id).unwrap().review), data["review"]);
    store.remove(None).unwrap();
    drop(store);
    assert_eq!(reviews(&History::open(dir.path()).unwrap()), 0);
}

#[test]
fn only_matching_scenes_answers_and_valid_coaching_can_be_saved() {
    for (path, value) in [
        ("/summary/exercise", json!("conversation-interview")),
        ("/review/answerNumber", json!(0)),
        ("/review/answerNumber", json!(1)),
        ("/review/answerNumber", json!(3)),
        ("/review/scene/listener", json!("A and B")),
        ("/review/scene/situation", json!("sk-fictional-key")),
        (
            "/review/scene",
            json!({"listener":"Mira","situation":"Talk","goal":"Other"}),
        ),
        ("/review/feedback/assessment/answers", json!(1)),
        (
            "/review/feedback/assessment/clarity/rating",
            json!("partly"),
        ),
        ("/review/feedback/assessment/clarity/evidence", json!([3])),
        (
            "/review/feedback/assessment/clarity/evidence",
            json!([2, 1]),
        ),
        (
            "/review/feedback/assessment/clarity",
            json!(["yes", "Looks good.", [1]]),
        ),
        (
            "/review/feedback/assessment/clarity/reason",
            json!("You sounded nervous."),
        ),
        (
            "/review/feedback/text",
            json!("Try using sk-fictional-key."),
        ),
        ("/review/feedback/text", json!("Prueba otra fecha.")),
        (
            "/review/feedback",
            json!({"text":"Invalid","privateNote":"Extra"}),
        ),
    ] {
        let mut data = example();
        *data.pointer_mut(path).unwrap() = value;
        if let Ok(request) = serde_json::from_value::<Save>(data) {
            assert_eq!(request.validate(None), Err(INVALID), "{path}");
        }
    }
    for field in ["conversation", "assessment"] {
        let mut data = example();
        let mut parent = &mut data["summary"];
        if field == "assessment" {
            parent = &mut parent["conversation"];
        }
        parent.as_object_mut().unwrap().remove(field);
        assert_eq!(
            serde_json::from_value::<Save>(data).unwrap().validate(None),
            Err(INVALID)
        );
    }
}

#[test]
fn cancelled_writes_roll_back_and_damaged_reviews_do_not_block_a_take() {
    let dir = tempfile::tempdir().unwrap();
    let mut store = History::open(dir.path()).unwrap();
    let mut studio = studio::Studio::default();
    let stale = studio.session.clone();
    studio.clear();
    let request = || serde_json::from_value(example()).unwrap();
    assert!(store.save(request(), None, &stale).is_err());
    assert!(store.list().unwrap().is_empty());
    assert_eq!(reviews(&store), 0);
    let clip = Clip::from_input(vec![0.12; RATE * 4], RATE, false).unwrap();
    clip.speech_verified.store(true, Ordering::Release);
    let mut save = request();
    save.audio_id = Some(1);
    let id = store.save(save, Some(&clip), &studio.session).unwrap();
    let mut invalid = example()["review"].take();
    invalid["scene"]["listener"] = json!("a panel");
    for content in [invalid.to_string(), "corrupt".into()] {
        store
            .0
            .execute("UPDATE session_reviews SET content=?1", [content])
            .unwrap();
        let rows = store.list().unwrap();
        assert!(rows[0].has_audio && rows[0].summary.is_some());
        assert!(!rows[0].has_review && rows[0].listener.is_none());
        let record = store.get(id).unwrap();
        assert!(record.wav.is_some() && record.review.is_none());
    }
    store.remove(Some(id)).unwrap();
    assert_eq!(reviews(&store), 0);
}

#[test]
fn spoken_language_is_independent_of_the_saved_review_language() {
    let dir = tempfile::tempdir().unwrap();
    let mut store = History::open(dir.path()).unwrap();
    let mut data = example();
    data["summary"]["conversation"]["words"] = Value::Null;
    data["review"]["feedback"]["language"] = json!("English");
    for name in ["Mixed", "French", "it", "Unknown"] {
        data["summary"]["language"] = json!(name);
        let id = store
            .save(
                serde_json::from_value(data.clone()).unwrap(),
                None,
                &studio::Session::default(),
            )
            .unwrap();
        assert_eq!(json!(store.get(id).unwrap().review), data["review"]);
        assert_eq!(json!(&store.list().unwrap()[0].summary)["language"], name);
    }
    data["review"]["feedback"]["language"] = json!("Arabic");
    assert_eq!(
        serde_json::from_value::<Save>(data.clone())
            .unwrap()
            .validate(None),
        Err(INVALID)
    );
    data["review"]["feedback"]["text"] = json!("جرّب توضيح القرار.");
    for dimension in ["clarity", "relevance", "goal"] {
        data["review"]["feedback"]["assessment"][dimension]["reason"] = json!("رفض المتحدث الطلب.");
    }
    assert_eq!(
        serde_json::from_value::<Save>(data.clone())
            .unwrap()
            .validate(None),
        Ok(())
    );
    data["summary"]["language"] = json!("private transcript");
    assert!(serde_json::from_value::<Save>(data).is_err());
}
