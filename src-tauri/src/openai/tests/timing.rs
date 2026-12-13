use super::*;

const WORDS: &str = "We should release the update tomorrow.";
const TASK: &str = "Explain the release plan.";

fn reply() -> Value {
    json!({
        "focus":"pacing","quote": WORDS,
        "insight":"A pause can set the release date apart from the recommendation.",
        "retry":"Replay the gap, then try saying the recommendation and date together.",
        "moment":"gap"
    })
}

pub(super) fn recorded(gap: bool) -> Clip {
    let voice: Vec<_> = (0..RATE)
        .map(|i| {
            let t = i as f32 * std::f32::consts::TAU / RATE as f32;
            0.15 * ((130. * t + (t * 3.).sin() * 15.).sin() + (463. * t).sin())
        })
        .collect();
    let mut samples = voice.clone();
    if gap {
        samples.extend([0.; RATE]);
    }
    samples.extend(voice);
    Clip::from_input(samples, RATE, false).unwrap()
}

pub(super) fn app() -> tauri::App<tauri::test::MockRuntime> {
    let app = mock_builder()
        .manage(credentials())
        .manage(studio::SharedStudio::default())
        .build(mock_context(noop_assets()))
        .unwrap();
    studio::begin_session(app.state()).unwrap();
    app
}

pub(super) fn preview(app: &tauri::App<tauri::test::MockRuntime>, clip: Clip) -> Value {
    let take = studio::lock(&app.state()).unwrap().insert(clip).unwrap();
    let measured = json!(block_on(crate::delivery::delivery(app.state(), take.id)).unwrap());
    let mut timing =
        json!({"takeId":take.id,"durationMs":take.duration_ms,"speechMs":measured["speechMs"]});
    if let Some(gap) = measured["gaps"].as_array().unwrap().first() {
        timing["gap"] = gap.clone();
    }
    timing
}

async fn coach(
    app: &tauri::App<tauri::test::MockRuntime>,
    timing: Value,
) -> Result<Value, &'static str> {
    let preview = serde_json::from_value(timing).unwrap();
    request_coaching(
        app.handle().clone(),
        1,
        true,
        WORDS.into(),
        TASK.into(),
        preview,
        None,
    )
    .await
    .map(|result| json!(result))
}

#[test]
fn a_verified_gap_can_be_replayed_without_sharing_a_take_id_or_audio() {
    let app = app();
    let mock = &app.state::<Credentials>().mock;
    let mut timing = preview(&app, recorded(true));
    assert!(timing["gap"]["startMs"].as_u64().unwrap() < timing["gap"]["endMs"].as_u64().unwrap());
    mock.respond(200, answer(reply()));
    assert_eq!(block_on(coach(&app, timing.clone())).unwrap(), reply());
    let visits = mock.visits.lock().unwrap();
    assert_eq!(visits.len(), 1);
    let body: Value = serde_json::from_slice(&visits[0].1).unwrap();
    timing.as_object_mut().unwrap().remove("takeId");
    assert_eq!(
        body["input"],
        json!({"task":TASK,"answer":WORDS,"timing":timing}).to_string()
    );
}

#[test]
fn timing_requires_consent_and_a_usable_matching_recording() {
    let app = app();
    let timing = preview(&app, recorded(true));
    let args = serde_json::from_value(timing.clone()).unwrap();
    assert!(
        block_on(request_coaching(
            app.handle().clone(),
            1,
            false,
            WORDS.into(),
            TASK.into(),
            args,
            None,
        ))
        .is_err()
    );
    for field in ["durationMs", "speechMs", "takeId", "gap"] {
        let mut changed = timing.clone();
        if field == "gap" {
            changed[field]["endMs"] = json!(100);
        } else {
            changed[field] = json!(12345);
        }
        assert!(block_on(coach(&app, changed)).is_err());
    }
    let mut edited = timing.clone();
    edited.as_object_mut().unwrap().remove("gap");
    assert!(block_on(coach(&app, edited)).is_err());
    for clip in [
        Clip::from_input(vec![0.; RATE], RATE, false).unwrap(),
        Clip::from_input(vec![0.5; RATE], RATE, true).unwrap(),
    ] {
        let stale = preview(&app, clip);
        assert!(block_on(coach(&app, stale)).is_err());
    }
    studio::discard_clip(app.state(), 1).unwrap();
    let next = preview(&app, recorded(true));
    assert_ne!(timing["takeId"], next["takeId"]);
    assert!(block_on(coach(&app, timing)).is_err());
    assert!(
        app.state::<Credentials>()
            .mock
            .visits
            .lock()
            .unwrap()
            .is_empty()
    );
}

#[test]
fn timing_only_supports_a_pacing_suggestion_when_it_identifies_a_real_gap() {
    let app = app();
    let mock = &app.state::<Credentials>().mock;
    let no_gap = preview(&app, recorded(false));
    assert!(no_gap["gap"].is_null());
    for timing in [Value::Null, no_gap] {
        mock.respond(200, answer(reply()));
        assert!(block_on(coach(&app, timing)).is_err());
    }
    let timing = preview(&app, recorded(true));
    for (field, value) in [
        ("moment", Value::Null),
        ("focus", json!("detail")),
        ("moment", json!("end")),
        ("moment", json!(500)),
    ] {
        let mut changed = reply();
        changed[field] = value;
        mock.respond(200, answer(changed));
        assert!(block_on(coach(&app, timing.clone())).is_err());
    }
    assert_eq!(mock.visits.lock().unwrap().len(), 6);
}

#[test]
fn discarding_a_take_after_sending_prevents_a_late_reply() {
    let app = app();
    let mock = &app.state::<Credentials>().mock;
    let timing = preview(&app, recorded(true));
    mock.respond(200, answer(reply()));
    block_on(async {
        let mut pending = std::pin::pin!(coach(&app, timing));
        std::future::poll_fn(|context| {
            assert!(pending.as_mut().poll(context).is_pending());
            if mock.visits.lock().unwrap().is_empty() {
                return std::task::Poll::Pending;
            }
            std::task::Poll::Ready(())
        })
        .await;
        studio::discard_clip(app.state(), 1).unwrap();
        assert!(pending.await.is_err());
    });
    assert_eq!(mock.visits.lock().unwrap().len(), 1);
}

#[test]
fn two_equal_gaps_offer_the_first_replay_range() {
    let app = app();
    let voice = recorded(false);
    let mut samples = voice.samples.clone();
    for _ in 0..2 {
        samples.extend([0.; RATE]);
        samples.extend_from_slice(&voice.samples);
    }
    let clip = Clip::from_input(samples, RATE, false).unwrap();
    let data = json!(crate::delivery::measure(&clip).unwrap());
    let gaps = data["gaps"].as_array().unwrap();
    assert_eq!(gaps.len(), 2);
    let length = |span: &Value| span["endMs"].as_u64().unwrap() - span["startMs"].as_u64().unwrap();
    assert_eq!(length(&gaps[0]), length(&gaps[1]));
    let mut timing = preview(&app, clip);
    let mock = &app.state::<Credentials>().mock;
    mock.respond(200, answer(reply()));
    assert_eq!(block_on(coach(&app, timing.clone())).unwrap(), reply());
    timing["gap"] = gaps[1].clone();
    assert!(block_on(coach(&app, timing)).is_err());
    assert_eq!(mock.visits.lock().unwrap().len(), 1);
}
