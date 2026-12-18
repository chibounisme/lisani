use super::*;

const FINAL: Turn = Turn::Feedback {};

fn practice(studio: &mut Studio) -> u32 {
    studio.in_practice = true;
    let id = Session::begin(studio, partner(), false).unwrap();
    let session = Session::current(studio, id).unwrap();
    assert!(session.take(FINAL, None).is_err());
    let turn = Turn::Opening {};
    let (mut partner, _, _) = session.take(turn, None).unwrap();
    partner.connection = Some(Connection::Dialogue(text::Dialogue::default()));
    Session::complete(studio, id, turn, partner, Ok(Reply::default())).unwrap();
    assert!(
        Session::current(studio, id)
            .unwrap()
            .take(FINAL, None)
            .is_err()
    );
    id
}

fn answer(studio: &mut Studio, id: u32, result: Result<Reply, &'static str>) {
    let session = Session::current(studio, id).unwrap();
    let clip = recording();
    clip.speech_verified.store(true, Ordering::Release);
    preview(&clip, "I can publish it. No, I can’t publish it.");
    session.recording = Some(1);
    let turn = Turn::Audio { id: 1 };
    let (partner, _, _) = session.take(turn, Some(&clip)).unwrap();
    assert!(session.take(FINAL, None).is_err());
    let success = result.is_ok();
    assert_eq!(
        Session::complete(studio, id, turn, partner, result).is_ok(),
        success
    );
}

#[test]
fn feedback_only_after_a_successful_answer_and_only_once() {
    let mut studio = Studio::default();
    let mut connected = partner();
    connected.connection = Some(Connection::Dialogue(text::Dialogue::default()));
    let preview = Session::begin(&mut studio, connected, true).unwrap();
    assert!(
        Session::current(&mut studio, preview)
            .unwrap()
            .take(FINAL, None)
            .is_err()
    );
    studio.clear();
    let failed = practice(&mut studio);
    answer(&mut studio, failed, Err(CLOSED));
    assert!(studio.conversation.is_none());
    let id = practice(&mut studio);
    answer(&mut studio, id, Ok(Reply::default()));
    let session = Session::current(&mut studio, id).unwrap();
    let (partner, _, input) = session.take(FINAL, None).unwrap();
    let Input::Feedback {
        prompt,
        scene,
        answers,
    } = input
    else {
        panic!()
    };
    assert_eq!(answers, 1);
    assert_eq!(scene, json!(partner.scene));
    assert!(!prompt.contains(scene["goal"].as_str().unwrap()));
    assert!(!prompt.contains("publish"));
    assert!(!session.can_record());
    assert!(session.take(FINAL, None).is_err());
    Session::complete(&mut studio, id, FINAL, partner, Ok(Reply::default())).unwrap();
    assert!(studio.conversation.is_none());
    practice(&mut studio);
    assert!(Session::current(&mut studio, id).is_err());
}

#[tokio::test]
async fn a_cancelled_final_reply_cannot_change_a_new_partner() {
    let mut studio = Studio::default();
    let id = practice(&mut studio);
    answer(&mut studio, id, Ok(Reply::default()));
    let session = Session::current(&mut studio, id).unwrap();
    let (old, cancel, _) = session.take(FINAL, None).unwrap();
    studio.clear();
    assert!(cancel.await.is_err());
    let next = practice(&mut studio);
    assert!(Session::complete(&mut studio, id, FINAL, old, Ok(Reply::default())).is_err());
    assert!(Session::current(&mut studio, next).unwrap().can_record());
}

#[test]
fn personal_scene_reaches_review_as_data_with_or_without_an_explicit_goal() {
    for situation in [
        "A deadline with my manager.",
        "A deadline with my manager. I want to ask for one more day.",
    ] {
        let mut studio = Studio::default();
        let id = practice(&mut studio);
        let description = json!({"situation": situation});
        let session = Session::current(&mut studio, id).unwrap();
        session.partner.as_mut().unwrap().scene =
            Some(serde_json::from_value(description.clone()).unwrap());
        answer(&mut studio, id, Ok(Reply::default()));
        let session = Session::current(&mut studio, id).unwrap();
        let (_, _, Input::Feedback { scene, prompt, .. }) = session.take(FINAL, None).unwrap()
        else {
            panic!()
        };
        assert_eq!(scene, description);
        assert!(!prompt.contains(situation));
        assert!(prompt.contains("explicitly states in the situation"));
        assert!(prompt.contains("If no such outcome is stated, use insufficient"));
    }
}

#[test]
fn counts_completed_answers_even_when_a_recording_expires() {
    let mut studio = Studio::default();
    let id = practice(&mut studio);
    for _ in 0..7 {
        answer(&mut studio, id, Ok(Reply::default()));
    }
    let session = Session::current(&mut studio, id).unwrap();
    let (partner, _, input) = session.take(FINAL, None).unwrap();
    let Input::Feedback {
        answers, prompt, ..
    } = input
    else {
        panic!()
    };
    assert_eq!(answers, 7);
    assert_eq!(partner.answers, 7);
    assert!(prompt.contains("7 completed speaker answers"));
    Session::complete(&mut studio, id, FINAL, partner, Ok(Reply::default())).unwrap();

    let next = practice(&mut studio);
    answer(&mut studio, next, Ok(Reply::default()));
    let session = Session::current(&mut studio, next).unwrap();
    let (partner, _, _) = session.take(FINAL, None).unwrap();
    assert_eq!(partner.answers, 1);
}
