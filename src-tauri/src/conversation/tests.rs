use super::*;
mod feedback;
use crate::{
    audio::RATE,
    delivery,
    speech::{Segment, Transcript},
};
use serde_json::json;
use std::sync::atomic::Ordering;
use tauri::{
    Manager,
    test::{mock_builder, mock_context, noop_assets},
};

pub(super) fn partner() -> Partner {
    let setup = serde_json::from_value(json!({
        "model":"gpt-6-luna", "revision":1, "voice":"system", "language":"English",
        "difficulty":"everyday", "speed":1
    }))
    .unwrap();
    Partner {
        setup,
        route: Route::Text,
        instructions: "Play a receptionist.".into(),
        scene: Some(serde_json::from_value(json!({
            "situation":"Reschedule a visit.", "listener":"A receptionist", "goal":"Change an appointment."
        })).unwrap()),
        answers: 0,
        connection: None,
    }
}

#[test]
fn only_the_introductory_scene_requests_the_welcome_question_on_both_routes() {
    let data = include_str!("../../../src/conversation/introduction.json");
    let mut fields: serde_json::Value = serde_json::from_str(data).unwrap();
    let intro: Scene = serde_json::from_value(fields.clone()).unwrap();
    let personal = Scene::Personal {
        situation: fields["situation"].as_str().unwrap().into(),
    };
    fields["goal"] = json!("Ask for an appointment.");
    let other: Scene = serde_json::from_value(fields).unwrap();
    let question = "Could you introduce yourself and tell me why you want to use Lisani?";
    let mut realtime = partner().setup;
    realtime.model = "gpt-realtime-2.1-mini".into();
    realtime.voice = "marin".into();
    realtime.language = "Arabic".into();
    for (setup, route) in [(realtime, Route::Realtime), (partner().setup, Route::Text)] {
        assert_eq!(setup.route(), Ok(route));
        let prompt = setup.instructions(Some(&intro)).unwrap();
        assert!(prompt.contains(question));
        assert!(prompt.contains(&format!("Speak {}.", setup.language)));
        for scene in [None, Some(&personal), Some(&other)] {
            assert!(!setup.instructions(scene).unwrap().contains(question));
        }
    }
}

#[test]
fn turns_never_accept_arbitrary_words_or_feedback_targets() {
    for turn in [
        json!({"kind":"opening"}),
        json!({"kind":"audio","id":1}),
        json!({"kind":"feedback"}),
    ] {
        assert!(serde_json::from_value::<Turn>(turn).is_ok());
    }
    for turn in [
        json!({"kind":"text","text":"How about Thursday?"}),
        json!({"kind":"opening","text":"How about Thursday?"}),
        json!({"kind":"audio","id":1,"text":"How about Thursday?"}),
        json!({"kind":"audio"}),
        json!({"kind":"feedback","id":1}),
        json!({"kind":"feedback","text":"Use a new partner."}),
    ] {
        assert!(
            serde_json::from_value::<Turn>(turn.clone()).is_err(),
            "{turn}"
        );
    }
}

#[tokio::test]
async fn cancelling_a_pending_turn_keeps_the_same_practice_available() {
    let app = mock_builder()
        .manage(SharedStudio::default())
        .build(mock_context(noop_assets()))
        .unwrap();
    let state = app.state::<SharedStudio>();
    studio::begin_session(state.clone()).unwrap();
    let mut ready = partner();
    ready.connection = Some(Connection::Dialogue(text::Dialogue::default()));
    let waiting = {
        let mut studio = studio::lock(&state).unwrap();
        Session::begin(&mut studio, ready, false).unwrap();
        studio.prepare_capture().unwrap()
    };
    studio::input::cancel_recording(state.clone())
        .await
        .unwrap();
    let mut studio = studio::lock(&state).unwrap();
    assert!(!studio.capturing());
    assert!(waiting.check().is_ok());
    assert!(studio.prepare_capture().is_ok());
}

#[tokio::test]
async fn end_or_reload_prevents_a_late_turn_from_reaching_another_session() {
    let mut studio = Studio::default();
    assert!(Session::begin(&mut studio, partner(), false).is_err());
    let id = Session::begin(&mut studio, partner(), true).unwrap();
    assert!(!studio.idle());
    assert!(Session::begin(&mut studio, partner(), true).is_err());
    let session = Session::current(&mut studio, id).unwrap();
    assert!(session.take(Turn::Audio { id: 1 }, None).is_err());
    let (_, cancelled, _) = session.take(Turn::Opening {}, None).unwrap();
    assert!(session.take(Turn::Opening {}, None).is_err());
    studio.clear();
    assert!(cancelled.await.is_err());
    assert!(studio.idle());
    let next = Session::begin(&mut studio, partner(), true).unwrap();
    assert_ne!(next, id);
    assert!(Session::current(&mut studio, id).is_err());
    assert!(Session::current(&mut studio, next).is_ok());
}

fn preview(clip: &Clip, words: &str) {
    let segments = words
        .split(' ')
        .enumerate()
        .map(|(i, text)| Segment {
            start_ms: i * 100,
            end_ms: (i + 1) * 100,
            text: text.into(),
        })
        .collect();
    clip.transcript.set(Transcript::new(segments)).unwrap();
}

fn recording() -> Clip {
    let samples = (0..RATE)
        .map(|i| {
            let t = i as f32 * std::f32::consts::TAU / RATE as f32;
            0.15 * ((130. * t + (t * 3.).sin() * 15.).sin() + (463. * t).sin())
        })
        .collect();
    Clip::from_input(samples, RATE, false).unwrap()
}

#[tokio::test]
async fn only_current_measured_speech_can_reach_the_selected_partner() {
    let app = mock_builder()
        .manage(SharedStudio::default())
        .build(mock_context(noop_assets()))
        .unwrap();
    let state = app.state::<SharedStudio>();
    studio::begin_session(state.clone()).unwrap();
    let mut ready = partner();
    ready.connection = Some(Connection::Dialogue(text::Dialogue::default()));
    let (id, clip) = {
        let mut studio = studio::lock(&state).unwrap();
        Session::begin(&mut studio, ready, false).unwrap();
        let id = studio.insert(recording()).unwrap().id;
        (id, studio.clip(id).unwrap())
    };
    assert!(Input::recorded(Route::Realtime, &clip).is_err());
    let measured = delivery::delivery(state.clone(), id).await.unwrap();
    assert_eq!(measured.signal, delivery::Signal::Usable);
    assert!(Input::recorded(Route::Text, &clip).is_err());
    let words = "Tuesday, sorry, Thursday. I can't do Tuesday.";
    preview(&clip, words);
    let Input::Audio(samples) = Input::recorded(Route::Realtime, &clip).unwrap() else {
        panic!()
    };
    assert_eq!(samples, clip.samples);
    let Input::Text(sent) = Input::recorded(Route::Text, &clip).unwrap() else {
        panic!()
    };
    assert_eq!(sent, words);
    {
        let mut studio = studio::lock(&state).unwrap();
        let session = studio.conversation.as_mut().unwrap();
        let send = |s: &mut Session| s.take(Turn::Audio { id }, Some(&clip));
        // An entry loaded from history has no current recording.
        assert!(send(session).is_err());
        session.recording = Some(id + 1);
        assert!(send(session).is_err());
        session.recording = Some(id);
        let (partner, _, _) = send(session).unwrap();
        assert!(studio.prepare_capture().is_err());
        let session = studio.conversation.as_mut().unwrap();
        session.partner = Some(partner);
        session.cancel = None;
        assert!(send(session).is_err());
    }
    studio::discard_clip(state, id).unwrap();
    assert!(Input::recorded(Route::Text, &clip).is_err());
    assert!(Input::recorded(Route::Realtime, &clip).is_err());
}

#[tokio::test]
async fn silence_and_lost_frames_never_submit_even_with_a_transcript() {
    let app = mock_builder()
        .manage(SharedStudio::default())
        .build(mock_context(noop_assets()))
        .unwrap();
    let state = app.state::<SharedStudio>();
    for clip in [
        Clip::from_input(vec![0.; RATE], RATE, false).unwrap(),
        Clip::from_input(recording().samples, RATE, true).unwrap(),
    ] {
        let id = studio::lock(&state).unwrap().insert(clip).unwrap().id;
        let clip = studio::lock(&state).unwrap().clip(id).unwrap();
        preview(&clip, "Thursday.");
        let measured = delivery::delivery(state.clone(), id).await.unwrap();
        assert_ne!(measured.signal, delivery::Signal::Usable);
        for route in [Route::Realtime, Route::Text] {
            assert!(Input::recorded(route, &clip).is_err());
        }
    }
}

#[test]
fn empty_or_sensitive_transcripts_never_reach_a_text_partner() {
    for words in [
        "",
        "  ",
        "A\0B",
        &"a".repeat(8193),
        "sk-fictional-key",
        "prefixsk-or-v1-fictional",
        "AIzaFictional123",
        "AQ.fictional-key",
        "Bearer fictional-key",
    ] {
        let clip = recording();
        clip.speech_verified.store(true, Ordering::Release);
        preview(&clip, words);
        assert!(Input::recorded(Route::Text, &clip).is_err());
    }
}
