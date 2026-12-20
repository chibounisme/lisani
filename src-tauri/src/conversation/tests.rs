use super::*;
use serde_json::Value;

impl Session {
    pub(crate) fn test_active(camera: bool) -> Box<Self> {
        Box::new(Self {
            id: 1,
            preview: false,
            recording: None,
            answers: 0,
            camera: Some(if camera { Choice::On } else { Choice::Off }),
            video_submitted: false,
            live_id: None,
            language: "English".into(),
            phase: Phase::Active {
                started: Instant::now(),
                usage_id: None,
            },
        })
    }
}

fn config() -> Config {
    Config {
        voice: "marin".into(),
        revision: 1,
        instructions: "Ask one question.".into(),
        live: false,
    }
}

fn begin(studio: &mut Studio) -> Result<u32, &'static str> {
    Session::begin(studio, config(), "English".into(), false)
}

#[test]
fn live_input_is_scoped_to_an_explicit_scene_and_does_not_carry_into_the_next_call() {
    let mut studio = Studio::default();
    studio.in_practice = true;
    for (live, preview) in [(true, false), (false, false), (true, true)] {
        let config = Config { live, ..config() };
        let id = Session::begin(&mut studio, config, "English".into(), preview).unwrap();
        let session = Session::current(&mut studio, id).unwrap();
        assert_eq!(session.live_id, (live && !preview).then_some(id));
        assert!(!session.can_record());
        Session::end(&mut studio, id).unwrap();
    }
}

#[test]
fn a_real_session_needs_practice_and_only_one_offer_can_start() {
    let mut studio = Studio::default();
    assert!(begin(&mut studio).is_err());
    studio.in_practice = true;
    let id = begin(&mut studio).unwrap();
    assert!(begin(&mut studio).is_err());
    let session = Session::current(&mut studio, id).unwrap();
    assert!(!session.can_record() && !session.camera());
    let (_, mut done) = session.connect(true).unwrap();
    assert!(session.busy());
    assert!(session.connect(false).is_err());
    assert!(!session.can_record());
    assert!(matches!(
        done.try_recv(),
        Err(oneshot::error::TryRecvError::Empty)
    ));
    studio.clear();
    assert!(matches!(
        done.try_recv(),
        Err(oneshot::error::TryRecvError::Closed)
    ));
    assert!(Session::current(&mut studio, id).is_err());
}

#[test]
fn old_id_cannot_close_a_new_session_or_access_preview_media() {
    let mut studio = Studio::default();
    let id = Session::begin(&mut studio, config(), "French".into(), true).unwrap();
    let session = Session::current(&mut studio, id).unwrap();
    assert!(session.connect(true).is_err());
    session.connect(false).unwrap();
    session.activate(Instant::now(), None, false);
    assert!(!session.can_record());
    assert!(session.connect(false).is_err());
    assert!(Session::camera_choice(&mut studio, id).is_none());
    Session::end(&mut studio, id).unwrap();
    studio.in_practice = true;
    let current = begin(&mut studio).unwrap();
    assert_ne!(id, current);
    assert!(Session::end(&mut studio, id).unwrap().is_none());
    assert!(Session::current(&mut studio, current).is_ok());
}

#[test]
fn a_negotiated_video_track_requires_consent_per_call_and_preserves_submitted_usage() {
    let mut studio = Studio::default();
    studio.in_practice = true;
    for video in [true, false, true] {
        let id = begin(&mut studio).unwrap();
        assert!(Session::camera_choice(&mut studio, id).is_none());
        Session::current(&mut studio, id)
            .unwrap()
            .connect(true)
            .unwrap();
        assert!(Session::camera_choice(&mut studio, id).is_none());
        let session = Session::current(&mut studio, id).unwrap();
        session.activate(Instant::now(), None, video);
        assert!(!session.camera());
        assert!(session.can_record());
        session.recording = Some(1);
        session.consume(1).unwrap();
        assert!(!session.video_submitted);
        assert_eq!(Session::camera_choice(&mut studio, id).is_some(), video);
        if video {
            *Session::camera_choice(&mut studio, id).unwrap() = Choice::On;
            let session = Session::current(&mut studio, id).unwrap();
            assert!(!session.video_submitted);
            session.recording = Some(2);
            session.consume(2).unwrap();
            *Session::camera_choice(&mut studio, id).unwrap() = Choice::Off;
        }
        let ended = Session::end(&mut studio, id).unwrap().unwrap();
        assert!(!ended.camera());
        assert_eq!(ended.video_submitted, video);
        assert!(Session::camera_choice(&mut studio, id).is_none());
    }
}

#[test]
fn only_issued_media_count_toward_review_even_after_playback_eviction() {
    let mut complete = 0;
    let mut missing = 0;
    let cases = include_str!("../../../docs/examples/conversation-review.jsonl");
    for line in cases.lines() {
        let case: Value = serde_json::from_str(line).unwrap();
        let mut session = Session::test_active(true);
        let turns = case["turns"].as_array().unwrap();
        let mut expected = 0;
        for turn in turns.iter().skip(1).step_by(2) {
            expected += 1;
            assert!(session.consume(expected).is_err());
            if turn["text"].is_null() {
                continue;
            }
            session.recording = Some(expected);
            assert!(session.consume(expected + 1).is_err());
            session.consume(expected).unwrap();
            assert!(session.consume(expected).is_err());
        }
        if turns.last().unwrap()["text"].is_null() {
            missing += 1;
            assert_eq!(session.answers + 1, expected);
        } else {
            complete += 1;
            assert_eq!(session.answers, expected);
        }
    }
    assert_eq!((complete, missing), (80, 16));
}

#[test]
fn a_discarded_draft_does_not_block_review_of_an_earlier_answer() {
    use tauri::{
        Manager,
        test::{mock_builder, mock_context, noop_assets},
    };
    let app = mock_builder()
        .manage(SharedStudio::default())
        .build(mock_context(noop_assets()))
        .unwrap();
    let shared = app.state::<SharedStudio>();
    let mut session = Session::test_active(false);
    session.recording = Some(1);
    session.consume(1).unwrap();
    session.recording = Some(2);
    studio::lock(&shared).unwrap().conversation = Some(session);
    studio::discard_clip(shared.clone(), 1).unwrap();
    assert_eq!(
        studio::lock(&shared)
            .unwrap()
            .conversation
            .as_ref()
            .unwrap()
            .recording,
        Some(2)
    );
    studio::discard_clip(shared.clone(), 2).unwrap();
    let state = studio::lock(&shared).unwrap();
    let active = state.conversation.as_ref().unwrap();
    assert_eq!(active.answers, 1);
    assert_eq!(active.recording, None);
}

#[test]
fn a_review_limit_does_not_cut_off_practice() {
    let mut session = Session::test_active(false);
    for id in 1..=101 {
        assert!(session.can_record());
        session.recording = Some(id);
        session.consume(id).unwrap();
    }
    assert_eq!(session.answers, 101);
}
