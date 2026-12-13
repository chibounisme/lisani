use super::*;
use serde_json::json;
use std::time::Instant;

fn partner() -> Partner {
    let setup = serde_json::from_value(json!({
        "model":"qwen3:4b-instruct", "voice":"system", "language":"English",
        "difficulty":"everyday", "speed":1
    }))
    .unwrap();
    Partner {
        setup,
        route: Route::Text(None),
        instructions: "Play a receptionist.".into(),
        connection: None,
    }
}

#[tokio::test]
async fn cancelling_a_pending_turn_keeps_the_same_practice_available() {
    use tauri::{
        Manager,
        test::{mock_builder, mock_context, noop_assets},
    };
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
    assert!(session.take(&Turn::Audio { id: 1 }).is_err());
    let (_, cancelled) = session.take(&Turn::Opening).unwrap();
    assert!(session.take(&Turn::Opening).is_err());
    studio.clear();
    assert!(cancelled.await.is_err());
    assert!(studio.idle());
    let next = Session::begin(&mut studio, partner(), true).unwrap();
    assert_ne!(next, id);
    assert!(Session::current(&mut studio, id).is_err());
    assert!(Session::current(&mut studio, next).is_ok());
}

#[test]
fn text_routes_never_receive_recordings_and_realtime_rejects_older_takes() {
    let mut studio = Studio::default();
    studio.in_practice = true;
    let mut ready = partner();
    ready.connection = Some(Connection::Dialogue(text::Dialogue::default()));
    let id = Session::begin(&mut studio, ready, false).unwrap();
    let session = Session::current(&mut studio, id).unwrap();
    session.recording = Some(8);
    assert!(session.take(&Turn::Audio { id: 8 }).is_err());
    assert!(session.take(&Turn::Text { text: "  ".into() }).is_err());
    for key in [
        "sk-fictional-key",
        "prefixsk-or-v1-fictional",
        "AIzaFictional123",
        "AQ.fictional-key",
        "Bearer fictional-key",
    ] {
        assert!(session.take(&Turn::Text { text: key.into() }).is_err());
    }
    session.partner.as_mut().unwrap().route = Route::Realtime;
    assert!(session.take(&Turn::Audio { id: 7 }).is_err());
    session.recording = Some(9);
    assert!(session.take(&Turn::Audio { id: 8 }).is_err());
    assert!(session.take(&Turn::Audio { id: 9 }).is_ok());
    assert!(studio.prepare_capture().is_err());
}

#[tokio::test]
#[ignore = "downloads the local voice runtime and model, then uses fictional speech"]
async fn local_voice_trial() {
    let start = Instant::now();
    let (_temp, server) = crate::local_voice::trial_server().await;
    let scene = serde_json::from_value(json!({
        "listener":"A receptionist", "situation":"The caller needs to move an appointment.",
        "goal":"Agree on an available day this week."
    }))
    .unwrap();
    let instructions = partner().setup.instructions(Some(&scene)).unwrap();
    let mut client = realtime::local(server, &instructions).await.unwrap();
    eprintln!("Voice connected in {:.1?}", start.elapsed());
    let samples = crate::speech::synthetic_voice();
    for input in [
        Input::Opening,
        Input::Audio(&samples),
        Input::Text("Please confirm the day."),
        Input::Text("Actually I can't do Thursday. Is Friday available instead?"),
        Input::Text("Which day did we settle on?"),
    ] {
        let now = Instant::now();
        let mut output = Output::test();
        let reply =
            tokio::time::timeout(Duration::from_secs(120), client.respond(input, &mut output))
                .await
                .unwrap()
                .unwrap();
        let days =
            ["tuesday", "thursday", "friday"].map(|day| reply.text.to_lowercase().contains(day));
        eprintln!(
            "First audio {:.1?}, complete {:.1?}, {} PCM bytes. Tue, Thu, Fri mentioned: {days:?}",
            output.first_audio.unwrap().duration_since(now),
            now.elapsed(),
            output.audio_bytes
        );
        assert!(output.audio_bytes > 0);
    }
}

#[test]
fn a_saved_take_loaded_during_practice_is_never_a_spoken_turn() {
    use crate::audio::{Clip, RATE};
    let mut studio = Studio::default();
    studio.in_practice = true;
    let mut ready = partner();
    ready.route = Route::Realtime;
    ready.connection = Some(Connection::Dialogue(text::Dialogue::default()));
    let id = Session::begin(&mut studio, ready, false).unwrap();
    let saved = studio
        .insert(Clip::from_input(vec![0.25; RATE], RATE, false).unwrap())
        .unwrap();
    let session = Session::current(&mut studio, id).unwrap();
    assert!(session.take(&Turn::Audio { id: saved.id }).is_err());
}
