use super::{Insertion, Session};

#[test]
fn appearance_lasts_for_one_dictation_and_accepts_only_display_preferences() {
    use super::Appearance;
    use serde_json::json;
    let mut session = Session::default();
    let dark = json!({"theme":"dark","largeText":true});
    let id = session
        .begin(serde_json::from_value(dark.clone()).unwrap())
        .unwrap();
    for phase in ["opening", "recording", "finishing"] {
        session.update(phase, &[], "", false, Insertion::Live);
        assert_eq!(
            serde_json::to_value(&session.frame).unwrap()["appearance"],
            dark
        );
    }
    session.end(id);
    session.begin(Appearance::default()).unwrap();
    assert_eq!(
        serde_json::to_value(&session.frame).unwrap()["appearance"],
        json!({"theme":"system","largeText":false})
    );
    for invalid in [
        json!({"theme":"invalid","largeText":true}),
        json!({"theme":"dark","largeText":true,"voice":"local"}),
    ] {
        assert!(serde_json::from_value::<Appearance>(invalid).is_err());
    }
}

#[test]
fn only_an_active_recording_can_stop_and_finishing_can_still_be_cancelled() {
    let mut session = Session::default();
    assert!(session.action(false).is_err());
    assert!(session.action(true).is_err());
    let id = session.begin(Default::default()).unwrap();
    assert!(session.begin(Default::default()).is_err());
    assert!(session.action(false).is_err());
    assert_eq!(session.action(true), Ok("dictation-cancel"));
    session.update(
        "recording",
        &[0.75],
        "Fictional example",
        true,
        Insertion::Live,
    );
    assert!(session.frame.as_ref().unwrap().clipping);
    assert_eq!(session.action(false), Ok("dictation-stop"));
    session.update(
        "finishing",
        &[0.75],
        "Ignore these words",
        true,
        Insertion::Live,
    );
    session.update(
        "recording",
        &[0.75],
        "Delayed caption",
        false,
        Insertion::Live,
    );
    assert!(session.action(false).is_err());
    assert_eq!(session.action(true), Ok("dictation-cancel"));
    let frame = session.frame.as_ref().unwrap();
    assert_eq!(frame.writing, Insertion::Off);
    assert!(frame.words.is_empty() && frame.levels.is_empty() && !frame.clipping);
    session.end(id);
    session.update(
        "recording",
        &[1.0],
        "Another delayed caption",
        false,
        Insertion::Live,
    );
    assert!(session.frame.is_none());
    assert!(session.action(true).is_err());
}

#[test]
fn closing_the_old_window_does_not_end_a_later_dictation() {
    let mut session = Session::default();
    let first = session.begin(Default::default()).unwrap();
    session.update("recording", &[], "First sentence", false, Insertion::Live);
    session.end(first);
    session.begin(Default::default()).unwrap();
    session.end(first);
    assert_eq!(session.action(true), Ok("dictation-cancel"));
    assert!(session.frame.unwrap().words.is_empty());
}

#[test]
fn the_display_only_keeps_recent_levels_and_the_end_of_the_caption() {
    let mut session = Session::default();
    session.begin(Default::default()).unwrap();
    let mut samples = vec![0.25; 100];
    samples.extend([f32::NAN, -0.2, 1.1]);
    let text = format!("{} مثال", "x".repeat(200));
    session.update("recording", &samples, &text, false, Insertion::Live);
    let frame = session.frame.as_ref().unwrap();
    assert_eq!(frame.levels.len(), 47);
    assert!(frame.levels.ends_with(&[0.0, 1.0]));
    assert_eq!(frame.words.chars().count(), 96);
    assert!(frame.words.ends_with("مثال"));
    session.update("recording", &[], "", false, Insertion::Live);
    assert!(session.frame.unwrap().words.is_empty());
}
