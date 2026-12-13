use super::*;
use timing::{app, preview, recorded};

const WORDS: &str = "Both tests failed. I recommend waiting until Thursday.";
const TASK: &str = "Give the team a release recommendation.";
const OPTIONS: [&str; 7] = [
    "opening",
    "detail",
    "nextStep",
    "reference",
    "split",
    "grammar",
    "pacing",
];

fn suggestion(focus: &str) -> Value {
    answer(json!({
        "quote": "I recommend waiting until Thursday.",
        "focus": focus,
        "insight": "The recommendation includes a specific day.",
        "retry": "Try stating the date before explaining the delay.",
        "moment": (focus == "pacing").then_some("gap"),
    }))
}

#[test]
fn only_the_selected_options_appear_in_instructions_schema_and_replies() {
    let app = app();
    let timing = serde_json::from_value(preview(&app, recorded(true))).unwrap();
    for (name, allowed) in [
        ("auto", &OPTIONS[..]),
        ("clarity", &OPTIONS[..5]),
        ("wording", &["grammar", "split", "reference"][..]),
        ("pacing", &["pacing"][..]),
    ] {
        let goal: Goal = serde_json::from_value(json!(name)).unwrap();
        let body = goal.body(Some(&timing), WORDS, TASK).unwrap();
        let instructions = body["instructions"].as_str().unwrap();
        let properties = &body["text"]["format"]["schema"]["properties"];
        let choices = properties["focus"]["enum"].as_array().unwrap();
        assert_eq!(choices.len(), allowed.len() + 1);
        assert!(choices.contains(&json!("abstain")));
        assert!(instructions.contains("return abstain"));
        let moments = &properties["moment"]["enum"];
        assert_eq!(
            *moments,
            if allowed.contains(&"pacing") {
                json!([null, "gap"])
            } else {
                json!([null])
            }
        );
        for focus in OPTIONS {
            let eligible = allowed.contains(&focus);
            assert_eq!(choices.contains(&json!(focus)), eligible);
            assert_eq!(instructions.contains(&format!("Use {focus} ")), eligible);
            assert_eq!(
                goal.parse(Some(&timing), WORDS, suggestion(focus)).is_ok(),
                eligible,
                "{name} with {focus}"
            );
        }
        let decline =
            answer(json!({"focus":"abstain","quote":"","insight":"","retry":"","moment":null}));
        let refusal = output(json!({"type":"refusal","refusal":"ignored"}));
        assert_eq!(
            goal.parse(Some(&timing), WORDS, decline).err(),
            goal.parse(Some(&timing), WORDS, refusal).err()
        );
    }
    for unsupported in ["", "grammar", "pitch", "Auto", "choose for me"] {
        assert!(serde_json::from_value::<Goal>(json!(unsupported)).is_err());
    }
}

#[test]
fn pacing_requires_consent_and_verified_timing_before_a_single_send() {
    let app = app();
    let mock = &app.state::<Credentials>().mock;
    let no_gap = preview(&app, recorded(false));
    let timing = preview(&app, recorded(true));
    let mut tampered = timing.clone();
    tampered["gap"]["startMs"] = json!(0);
    let send = |consent, timing| {
        block_on(request_coaching(
            app.handle().clone(),
            1,
            consent,
            WORDS.into(),
            TASK.into(),
            serde_json::from_value(timing).unwrap(),
            Some(Goal::Pacing),
        ))
    };
    assert!(send(false, timing.clone()).is_err());
    for ineligible in [Value::Null, no_gap, tampered] {
        assert!(send(true, ineligible).is_err());
    }
    assert!(mock.visits.lock().unwrap().is_empty());
    mock.respond(200, suggestion("pacing"));
    assert!(send(true, timing).is_ok());
    let visits = mock.visits.lock().unwrap();
    assert_eq!(visits.len(), 1);
    let body: Value = serde_json::from_slice(&visits[0].1).unwrap();
    assert_eq!(body["model"], "gpt-6-luna");
    assert_eq!(body["reasoning"]["effort"], "none");
    assert_eq!(body["text"]["format"]["type"], "json_schema");
    assert!(!body.to_string().contains("prompt_cache_breakpoint"));
    assert!(!body["input"].as_str().unwrap().contains("takeId"));
}

#[test]
fn a_different_focus_or_incomplete_response_is_never_retried() {
    let app = app();
    let mock = &app.state::<Credentials>().mock;
    mock.respond(200, suggestion("grammar"));
    let call = |goal| {
        block_on(request_coaching(
            app.handle().clone(),
            1,
            true,
            WORDS.into(),
            TASK.into(),
            None,
            goal,
        ))
    };
    assert!(call(Some(Goal::Clarity)).is_err());
    assert_eq!(mock.visits.lock().unwrap().len(), 1);
    mock.respond(200, suggestion("grammar"));
    assert!(call(Some(Goal::Wording)).is_ok());
    mock.respond(200, suggestion("grammar"));
    assert!(call(None).is_ok());
    let requests = mock.visits.lock().unwrap();
    assert_eq!(requests.len(), 3);
    for (index, goal) in [Goal::Clarity, Goal::Wording, Goal::Auto]
        .into_iter()
        .enumerate()
    {
        let original = goal.body(None, WORDS, TASK).unwrap();
        let sent: Value = serde_json::from_slice(&requests[index].1).unwrap();
        assert_eq!(sent, original);
    }
}

#[test]
fn only_one_completed_assistant_message_can_supply_a_suggestion() {
    let parse = |data| Goal::Wording.parse(None, WORDS, data).is_ok();
    let valid = suggestion("grammar");
    let mut response = valid.clone();
    response["output"]
        .as_array_mut()
        .unwrap()
        .insert(0, json!({"type":"reasoning"}));
    assert!(parse(response.clone()));
    response["output"][0]["status"] = json!("incomplete");
    assert!(!parse(response));
    for status in ["incomplete", "cancelled", "queued", "in_progress", "failed"] {
        let mut response = valid.clone();
        response["status"] = json!(status);
        assert!(!parse(response));
    }
    let mut response = valid.clone();
    response["incomplete_details"] = json!({"reason":"max_output_tokens"});
    assert!(!parse(response));
    let mut response = valid.clone();
    response["output"]
        .as_array_mut()
        .unwrap()
        .push(valid["output"][0].clone());
    assert!(!parse(response));
    let mut response = valid.clone();
    response["output"][0]["content"]
        .as_array_mut()
        .unwrap()
        .push(json!({"type":"refusal"}));
    assert!(!parse(response));
}
